"""Receptores Push de relojes biométricos (Hikvision ISAPI, ZKTeco ADMS y simulador)."""

import datetime
import json
import os
import xml.etree.ElementTree as ET
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse, PlainTextResponse

import config
import core.database as db
from routers.common import (
    CAPTURES_DIR,
    VALID_SUB_EVENT_TYPES,
    ZK_VERIFY_TO_SUB_EVENT,
    normalize_zkteco_timestamp,
    require_rh_active,
    safe_int,
)

router = APIRouter(tags=["Webhooks & Push"])

# ==========================================
# PROTOCOLO HIKVISION ONE-WAY PUSH (RELOJ ➔ SERVIDOR)
# ==========================================

def parse_event_payload(payload_str: str) -> dict:
    """Extrae datos de evento desde XML o JSON enviados por el reloj Hikvision."""
    data = {}
    clean = payload_str.strip()
    if not clean:
        return data

    if clean.startswith("{"):
        try:
            raw_json = json.loads(clean)
            if isinstance(raw_json, dict):
                data.update(raw_json)
                for key, val in raw_json.items():
                    if isinstance(val, dict):
                        data.update(val)
                return data
        except Exception:
            pass

    if clean.startswith("<?xml") or "<EventNotificationAlert" in clean or "<" in clean:
        try:
            root = ET.fromstring(clean)
            for elem in root.iter():
                tag = elem.tag.split("}")[-1] if "}" in elem.tag else elem.tag
                if elem.text and elem.text.strip():
                    data[tag] = elem.text.strip()
            return data
        except Exception:
            pass

    return data


@router.post("/api/v1/webhooks/hikvision/{webhook_token}")
@router.post("/api/v1/webhooks/hikvision")
@router.post("/ISAPI/Event/notification/alertStream")
async def receive_hikvision_webhook(request: Request, webhook_token: Optional[str] = None):
    """
    Receptor Unidireccional (One-Way Push: Reloj ➔ Servidor).
    El reloj Hikvision sube automáticamente sus eventos y latidos a este endpoint.
    Identifica la Empresa y Sucursal mediante `webhook_token`.
    """
    if not (webhook_token or "").strip() and not config.ALLOW_LEGACY_UNAUTHENTICATED_WEBHOOK:
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={
                "status": "error",
                "detail": "Token de reloj requerido en la URL (/api/v1/webhooks/hikvision/{webhook_token}).",
            },
        )

    content_type = request.headers.get("Content-Type", "")
    event_str = ""
    photo_bytes = None

    if "multipart/form-data" in content_type:
        form = await request.form()
        for field_name, field_value in form.items():
            if hasattr(field_value, "read"):
                raw = await field_value.read()
                if raw.startswith(b"<?xml") or b"EventNotificationAlert" in raw or b"AccessControllerEvent" in raw or raw.strip().startswith(b"{"):
                    event_str = raw.decode("utf-8", errors="ignore")
                elif raw.startswith(b"\xff\xd8"):
                    photo_bytes = raw
            elif isinstance(field_value, str):
                if "EventNotificationAlert" in field_value or "AccessControllerEvent" in field_value or field_value.strip().startswith("{") or field_name == "event_log":
                    event_str = field_value
    else:
        raw_body = await request.body()
        event_str = raw_body.decode("utf-8", errors="ignore")

    photo_filename = ""
    if photo_bytes:
        photo_filename = f"capture_{db.now_mexico().strftime('%Y%m%d_%H%M%S')}_{os.urandom(2).hex()}.jpg"
        (CAPTURES_DIR / photo_filename).write_bytes(photo_bytes)

    event_data = parse_event_payload(event_str)
    device_serial = event_data.get("serialNumber") or event_data.get("macAddress") or event_data.get("deviceName")

    # Identificar el reloj y su sucursal/empresa
    clock = db.get_clock_by_webhook_token(webhook_token=webhook_token, serial_or_name=device_serial)
    if not clock:
        return JSONResponse(status_code=status.HTTP_404_NOT_FOUND, content={"status": "error", "note": "unknown_clock_token"})

    # Actualizar heartbeat del reloj a ONLINE
    db.touch_clock_heartbeat(clock["id"])

    event_type = event_data.get("eventType", "")
    major_type = safe_int(event_data.get("majorEventType") or event_data.get("major"))
    sub_type = safe_int(event_data.get("subEventType") or event_data.get("minor"))

    is_access_event = (event_type == "AccessControllerEvent" or major_type == 5)
    if not is_access_event or sub_type not in VALID_SUB_EVENT_TYPES:
        return JSONResponse(status_code=status.HTTP_200_OK, content={"status": "success", "note": "heartbeat_or_ignored_minor"})

    emp_no = event_data.get("employeeNoString") or event_data.get("employeeNo")
    if not emp_no:
        return JSONResponse(status_code=status.HTTP_200_OK, content={"status": "success", "note": "no_employee"})

    raw_name = (event_data.get("name") or "").strip()
    nombre = raw_name if raw_name else f"Empleado #{emp_no}"
    dt_str = event_data.get("dateTime") or event_data.get("time") or db.now_mexico().isoformat(timespec="seconds")
    serial_no = safe_int(event_data.get("serialNo")) or None

    target = db.resolve_clock_target(clock, str(emp_no))
    if target is None:
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={"status": "success", "inserted": False, "note": "ignored_unassigned_id"}
        )
    target_emp_id, target_suc_id = target

    result = db.record_checkin(
        serial_no=serial_no,
        emp_no=str(emp_no),
        nombre=nombre,
        tipo_evento="AccessControllerEvent",
        sub_event_type=sub_type,
        fecha_hora=dt_str,
        reloj_nombre=clock["nombre"],
        empresa_id=target_emp_id,
        sucursal_id=target_suc_id,
        reloj_id=clock["id"],
        foto_captura=photo_filename
    )

    return JSONResponse(status_code=status.HTTP_200_OK, content={"status": "success", "inserted": result.get("inserted", False)})


# ==========================================
# PROTOCOLO ZKTECO ADMS / PUSH SDK (/iclock)
# ==========================================

@router.get("/iclock/cdata", response_class=PlainTextResponse)
async def zkteco_adms_handshake(request: Request):
    """Handshake inicial y heartbeat GET /iclock/cdata?SN=...&options=all"""
    params = dict(request.query_params)
    sn = (params.get("SN") or "").strip()
    options = (params.get("options") or "").strip().lower()
    print(f"[ZKTECO HANDSHAKE] params={params}")

    if sn:
        clock = db.get_clock_by_serial(sn)
        if clock:
            db.touch_clock_heartbeat(clock["id"])

    if options == "all" and sn:
        pushver = (params.get("pushver") or "").strip()
        tz_value = "-360" if pushver.startswith("3.") else "-6"
        body = "\n".join([
            f"GET OPTION FROM: {sn}",
            "Stamp=0",
            "OpStamp=0",
            "ErrorDelay=30",
            "Delay=10",
            "TransTimes=00:00;14:05",
            "TransInterval=1",
            "TransFlag=TransData AttLog\tOpLog\tAttPhoto\tEnrollUser\tChgUser\tEnrollFP\tChgFP\tFPImag\tFACE\tUserPic",
            f"TimeZone={tz_value}",
            "Realtime=1",
            "Encrypt=0",
        ]) + "\n"
        return PlainTextResponse(body)

    return PlainTextResponse("OK")


@router.post("/iclock/cdata", response_class=PlainTextResponse)
async def zkteco_adms_receive_data(request: Request):
    """Recepción de checadas ZKTeco ADMS (table=ATTLOG separado por tabuladores) en una sola transacción por lote."""
    sn = (request.query_params.get("SN") or "").strip()
    table = (request.query_params.get("table") or "").strip().upper()
    clock = db.get_clock_by_serial(sn) if sn else None
    if not clock:
        return PlainTextResponse("OK: 0", status_code=404)

    if table != "ATTLOG":
        db.touch_clock_heartbeat(clock["id"])
        return PlainTextResponse("OK")

    raw_bytes = await request.body()
    raw_body = raw_bytes.decode("utf-8", errors="ignore")
    events = []

    for raw_line in raw_body.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        parts = [p.strip() for p in line.split("\t")]
        if len(parts) < 2 or not parts[0]:
            continue

        emp_no = parts[0]
        dt_iso = normalize_zkteco_timestamp(parts[1])

        verify_code = safe_int(parts[3]) if len(parts) > 3 and parts[3] != "" else 1
        sub_type = ZK_VERIFY_TO_SUB_EVENT.get(verify_code, 38)

        events.append({
            "serial_no": None,
            "emp_no": emp_no,
            "nombre": f"Empleado #{emp_no}",
            "tipo_evento": "ZKTecoADMS",
            "sub_event_type": sub_type,
            "fecha_hora": dt_iso
        })

    if not events:
        db.touch_clock_heartbeat(clock["id"])
        return PlainTextResponse("OK: 0")

    res = db.record_checkins_batch(events, clock)
    return PlainTextResponse(f"OK: {res['processed']}")


@router.get("/iclock/getrequest", response_class=PlainTextResponse)
async def zkteco_adms_getrequest(request: Request):
    """Polling periódico del reloj ZKTeco para mantener estado ONLINE."""
    sn = (request.query_params.get("SN") or "").strip()
    if sn:
        clock = db.get_clock_by_serial(sn)
        if clock:
            db.touch_clock_heartbeat(clock["id"])
    return PlainTextResponse("OK")


@router.post("/iclock/devicecmd", response_class=PlainTextResponse)
async def zkteco_adms_devicecmd(request: Request):
    """Confirmación de comandos de terminal ZKTeco."""
    sn = (request.query_params.get("SN") or "").strip()
    if sn:
        clock = db.get_clock_by_serial(sn)
        if clock:
            db.touch_clock_heartbeat(clock["id"])
    return PlainTextResponse("OK")


@router.post("/api/devices/{device_id}/simulate-push")
async def api_simulate_clock_push(
    device_id: int,
    payload: Dict[str, Any] = Body(default={}),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Simulador local/cloud de checada One-Way Push para probar que un reloj de una sucursal
    sube eventos al servidor usando su `webhook_token` y auto-registra empleados si son nuevos.
    """
    conn = db.get_conn()
    clk = conn.execute("SELECT * FROM relojes WHERE id = ?", (device_id,)).fetchone()
    if not clk:
        conn.close()
        raise HTTPException(status_code=404, detail="Reloj no encontrado.")

    if not db.user_has_company_access(user["id"], clk["empresa_id"]):
        conn.close()
        raise HTTPException(status_code=403, detail="No tienes acceso a la empresa de este reloj.")

    emp_no = str(payload.get("codigo_empleado") or "").strip()
    nombre = str(payload.get("nombre") or "").strip()
    sub_type = int(payload.get("sub_event_type") or 75)  # 75 = ROSTRO por defecto

    if not emp_no:
        emp_row = conn.execute(
            "SELECT codigo_empleado, nombre FROM empleados WHERE sucursal_id = ? ORDER BY id ASC LIMIT 1",
            (clk["sucursal_id"],)
        ).fetchone()
        if emp_row:
            emp_no = str(emp_row["codigo_empleado"])
            nombre = emp_row["nombre"]
        else:
            emp_no = "1"
            nombre = "Colaborador Demo"
    clk_dict = dict(clk)
    conn.close()

    target = db.resolve_clock_target(clk_dict, emp_no)
    if target is None:
        return {
            "ok": True,
            "status": "success",
            "ignored": True,
            "message": f"Checada de #{emp_no} ignorada por política del reloj compartido '{clk_dict['nombre']}'."
        }
    target_emp_id, target_suc_id = target

    now_mx = db.now_mexico()
    now_iso = now_mx.isoformat(timespec="seconds")
    res = db.record_checkin(
        serial_no=int(now_mx.timestamp()) % 100000,
        emp_no=emp_no,
        nombre=nombre or f"Empleado #{emp_no}",
        tipo_evento="AccessControllerEvent",
        sub_event_type=sub_type,
        fecha_hora=now_iso,
        reloj_nombre=clk_dict["nombre"],
        empresa_id=target_emp_id,
        sucursal_id=target_suc_id,
        reloj_id=clk_dict["id"]
    )
    return {
        "ok": True,
        "status": "success",
        "record": res,
        "message": f"Evento Push recibido desde '{clk_dict['nombre']}' para #{emp_no} ({res.get('nombre')})."
    }

