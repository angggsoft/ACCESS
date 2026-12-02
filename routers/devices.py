"""Administración de relojes checadores, ruteo multi-empresa y seguridad de historial."""

import asyncio
import datetime
import json
import secrets
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request, status

import core.database as db
import core.mailer as mailer
from routers.common import (
    _list_enriched_devices_for_scope,
    get_server_base_url,
    require_rh_active,
)

router = APIRouter(tags=["Devices"])

# --- RELOJES CHECADORES (ONE-WAY PUSH) ---

@router.get("/api/devices")
async def api_get_devices(
    request: Request,
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=(sucursal_id == 0)
    )
    conn = db.get_conn()
    branch_rows = conn.execute("SELECT id, nombre FROM sucursales WHERE empresa_id = ?", (emp_id,)).fetchall()
    branches_map = {int(b["id"]): b["nombre"] for b in branch_rows}
    conds = ["empresa_id = ?"]
    params = [emp_id]
    if suc_id:
        conds.append("sucursal_id = ?")
        params.append(suc_id)
    clk_cnt_rows = conn.execute(
        "SELECT reloj_id, COUNT(*) AS c FROM checadas WHERE empresa_id = ? AND reloj_id IS NOT NULL GROUP BY reloj_id",
        (emp_id,)
    ).fetchall()
    records_counts_map = {int(r["reloj_id"]): int(r["c"] or 0) for r in clk_cnt_rows}
    rows = _list_enriched_devices_for_scope(conn, request, emp_id, suc_id, branches_map, records_counts_map)
    conn.close()
    return {"status": "success", "devices": rows}


@router.get("/api/devices/{device_id}/routing")
async def api_get_device_routing(
    device_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """Obtiene la configuración multi-empresa, empresas elegibles e IDs detectados de un reloj."""
    res = db.get_clock_routing_config(user["id"], device_id)
    if not res.get("ok"):
        raise HTTPException(
            status_code=int(res.get("status_code") or 400),
            detail=res.get("error") or "No se pudo consultar la configuración de empresas del reloj."
        )
    return {"status": "success", **res}


@router.put("/api/devices/{device_id}/routing")
async def api_save_device_routing(
    device_id: int,
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """Guarda la configuración multi-empresa (IDs del reloj -> empresa/sucursal destino) y opcionalmente sincroniza historial previo."""
    es_compartido = bool(payload.get("es_compartido", False))
    politica_no_asignados = str(payload.get("politica_no_asignados") or "EMPRESA_BASE").strip().upper()
    routes = payload.get("routes") if isinstance(payload.get("routes"), list) else []
    sync_history = bool(payload.get("sync_history", False))
    res = db.save_clock_routing_config(
        user_id=user["id"],
        device_id=device_id,
        es_compartido=es_compartido,
        politica_no_asignados=politica_no_asignados,
        routes=routes,
        sync_history=sync_history
    )
    if not res.get("ok"):
        raise HTTPException(
            status_code=int(res.get("status_code") or 400),
            detail=res.get("error") or "No se pudo guardar la configuración de empresas del reloj."
        )
    return {"status": "success", **res}


@router.post("/api/devices")
async def api_add_device(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Registra un nuevo reloj checador en la sucursal seleccionada y genera su `webhook_token` único
    para que el reloj físico envíe sus checadas (One-Way Push: Reloj ➔ Servidor).
    """
    req_emp_id = payload.get("empresa_id")
    req_suc_id = payload.get("sucursal_id")
    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, req_suc_id)
    if not emp_id or not suc_id:
        raise HTTPException(status_code=400, detail="Selecciona una empresa y sucursal válidas.")

    device_id = payload.get("id")
    marca = (payload.get("marca") or "HIKVISION").strip().upper()
    if marca not in ("HIKVISION", "ZKTECO"):
        marca = "HIKVISION"

    nombre = (payload.get("nombre") or "Nuevo Reloj").strip()
    ip = (payload.get("ip") or "DHCP / Remoto").strip()
    puerto = int(payload.get("puerto") or 80)
    default_model = "SpeedFace-V5L / MB360" if marca == "ZKTECO" else "DS-K1T320MFWX-B"
    modelo = (payload.get("modelo") or default_model).strip()
    serie_raw = (payload.get("serie") or "").strip()
    if marca == "ZKTECO" and not serie_raw:
        raise HTTPException(status_code=400, detail="El Número de Serie (SN) es obligatorio para relojes ZKTeco ADMS.")
    serie = serie_raw or f"HIK-{secrets.token_hex(4).upper()}"

    mac = (payload.get("mac") or "Automática Push").strip()
    firmware = (payload.get("firmware") or "V3.5.2").strip()
    area_asignada = (payload.get("area_asignada") or "General").strip()
    ubicacion = (payload.get("ubicacion") or "Acceso Principal").strip()
    default_red = "ADMS Cloud Push (/iclock)" if marca == "ZKTECO" else "Cloud Push (HTTP Listening)"
    red_tipo = (payload.get("red_tipo") or default_red).strip()

    conn = db.get_conn()
    cur = conn.cursor()
    base_srv = get_server_base_url(request)

    if device_id:
        existing_clk = cur.execute(
            "SELECT * FROM relojes WHERE id = ? AND empresa_id = ?",
            (int(device_id), emp_id)
        ).fetchone()
        if not existing_clk:
            conn.close()
            raise HTTPException(status_code=404, detail="Reloj no encontrado.")
        cur.execute("""
            UPDATE relojes
            SET nombre = ?, marca = ?, modelo = ?, serie = ?, area_asignada = ?, ubicacion = ?, red_tipo = ?
            WHERE id = ? AND empresa_id = ?
        """, (nombre, marca, modelo, serie, area_asignada, ubicacion, red_tipo, int(device_id), emp_id))
        conn.commit()
        token_existing = existing_clk["webhook_token"] or ""
        conn.close()
        return {
            "status": "success",
            "id": int(device_id),
            "marca": marca,
            "modelo": modelo,
            "webhook_token": token_existing,
            "webhook_url": f"{base_srv}/iclock/cdata?SN={serie}" if marca == "ZKTECO" else f"{base_srv}/api/v1/webhooks/hikvision/{token_existing}"
        }

    sub = db.get_user_subscription(user["id"])
    if sub["relojes_usados"] >= sub["max_relojes"]:
        conn.close()
        raise HTTPException(
            status_code=403,
            detail=f"Límite de relojes alcanzado ({sub['relojes_usados']}/{sub['max_relojes']} contratados). Amplía tu suscripción para registrar más relojes."
        )

    slug = "".join(c for c in nombre.lower() if c.isalnum())[:10] or "reloj"
    prefix = "zk" if marca == "ZKTECO" else "hik"
    webhook_token = f"{prefix}_{slug}_{secrets.token_hex(4)}"
    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    cur.execute("""
        INSERT INTO relojes (
            empresa_id, sucursal_id, nombre, marca, modelo, serie, mac, firmware, ip, puerto, usuario, password,
            red_tipo, area_asignada, ubicacion, webhook_token, estado, ultima_sincronizacion
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin', '', ?, ?, ?, ?, 'ONLINE', ?)
    """, (emp_id, suc_id, nombre, marca, modelo, serie, mac, firmware, ip, puerto, red_tipo, area_asignada, ubicacion, webhook_token, now_str))
    new_id = cur.lastrowid
    conn.commit()
    conn.close()

    webhook_path = "/iclock/cdata" if marca == "ZKTECO" else f"/api/v1/webhooks/hikvision/{webhook_token}"
    return {
        "status": "success",
        "id": new_id,
        "nombre": nombre,
        "estado": "ONLINE",
        "marca": marca,
        "modelo": modelo,
        "serial": serie,
        "webhook_token": webhook_token,
        "webhook_path": webhook_path,
        "webhook_url": f"{base_srv}/iclock/cdata?SN={serie}" if marca == "ZKTECO" else f"{base_srv}{webhook_path}"
    }


@router.post("/api/devices/{device_id}/security-code")
async def api_device_security_code(
    device_id: int,
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Envía un código de verificación de 6 dígitos ÚNICAMENTE al correo del
    administrador propietario (OWNER) de la empresa para autorizar el reinicio
    de historial o la eliminación de un reloj que cuenta con registros.
    """
    action = str(payload.get("action") or "").strip().upper()
    if action not in ("RESET_RECORDS", "DELETE_CLOCK"):
        raise HTTPException(status_code=400, detail="Acción de seguridad inválida.")

    sys_cfg = db.get_system_email_config(mask_password=False)
    if not sys_cfg.get("is_configured"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El servicio de correo del sistema no está configurado para enviar códigos de verificación."
        )

    code_res = db.create_clock_action_verification_code(
        user_id=user["id"],
        device_id=device_id,
        action=action,
        expires_minutes=10,
        cooldown_seconds=45
    )
    if not code_res.get("ok"):
        raise HTTPException(
            status_code=int(code_res.get("status_code") or 400),
            detail=code_res.get("error") or "No se pudo generar el código de verificación."
        )

    action_label = (
        "Reiniciar historial de checadas"
        if action == "RESET_RECORDS"
        else "Eliminar reloj con historial"
    )
    html_body = mailer.generate_clock_security_code_html(
        admin_name=code_res["owner_nombre"],
        company_name=code_res["empresa_nombre"],
        clock_name=code_res["clock_nombre"],
        action_label=action_label,
        records_count=code_res["records_count"],
        code=code_res["code"],
        expires_minutes=code_res["expires_minutes"]
    )
    text_body = (
        f"Hola {code_res['owner_nombre']},\n\n"
        f"Se solicitó la acción '{action_label}' para el reloj '{code_res['clock_nombre']}' "
        f"de la empresa '{code_res['empresa_nombre']}' ({code_res['records_count']} checadas).\n\n"
        f"Tu código de autorización de 6 dígitos es: {code_res['code']}\n"
        f"Este código expira en {code_res['expires_minutes']} minutos."
    )
    mail_res = await asyncio.to_thread(
        mailer.send_email_message,
        to_email=code_res["email"],
        subject=f"ACCESS — Código de seguridad para {code_res['clock_nombre']}",
        html_content=html_body,
        text_content=text_body,
        config_override=sys_cfg
    )
    if not mail_res.get("ok"):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="No se pudo enviar el código de verificación al correo del administrador."
        )

    return {
        "ok": True,
        "status": "success",
        "masked_email": code_res["masked_email"],
        "records_count": code_res["records_count"],
        "expires_in_minutes": code_res["expires_minutes"],
        "message": f"Código de verificación enviado al administrador ({code_res['masked_email']})."
    }


@router.post("/api/devices/{device_id}/reset-records")
async def api_reset_device_records(
    device_id: int,
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Reinicia/limpia el historial de checadas de un reloj (todo o por rango de fechas).
    Exclusivo del OWNER de la empresa; requiere contraseña actual + código de 6 dígitos
    enviado al correo del administrador.
    """
    ctx = db.get_clock_security_context(device_id)
    if not ctx:
        raise HTTPException(status_code=404, detail="Reloj no encontrado.")
    if not db.is_company_owner(user["id"], ctx["empresa_id"]):
        raise HTTPException(
            status_code=403,
            detail="Solo el administrador propietario de la empresa puede reiniciar el historial de un reloj."
        )
    if ctx["records_count"] <= 0:
        raise HTTPException(status_code=400, detail="Este reloj no tiene registros en su historial.")

    password = str(payload.get("password") or "")
    code = str(payload.get("code") or "")
    scope = str(payload.get("scope") or "all").strip().lower()
    date_from = str(payload.get("date_from") or "").strip()[:10] if scope == "range" else None
    date_to = str(payload.get("date_to") or "").strip()[:10] if scope == "range" else None
    delete_orphan_employees = bool(payload.get("delete_orphan_employees", False))

    if scope == "range" and not (date_from or date_to):
        raise HTTPException(status_code=400, detail="Indica al menos una fecha de inicio o fin para el rango.")
    if not db.verify_user_password_by_id(user["id"], password):
        raise HTTPException(status_code=401, detail="Contraseña del administrador incorrecta.")

    v_res = db.verify_clock_action_verification_code(
        owner_user_id=ctx["owner_user_id"],
        device_id=device_id,
        action="RESET_RECORDS",
        code=code
    )
    if not v_res.get("ok"):
        raise HTTPException(status_code=400, detail=v_res.get("error") or "Código de verificación inválido.")

    res = db.reset_clock_records(
        device_id=device_id,
        date_from=date_from,
        date_to=date_to,
        delete_orphan_employees=delete_orphan_employees
    )
    return {
        "ok": True,
        "status": "success",
        "deleted_records": res["deleted_records"],
        "deleted_employees": res["deleted_employees"],
        "remaining_records": res["remaining_records"]
    }


@router.delete("/api/devices/{device_id}")
async def api_delete_device(
    device_id: int,
    request: Request,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    ctx = db.get_clock_security_context(device_id)
    if not ctx or not db.user_has_company_access(user["id"], ctx["empresa_id"]):
        raise HTTPException(status_code=403, detail="No tienes permiso para eliminar este reloj.")

    payload: Dict[str, Any] = {}
    try:
        raw_body = await request.body()
        if raw_body and raw_body.strip():
            parsed = json.loads(raw_body.decode("utf-8"))
            if isinstance(parsed, dict):
                payload = parsed
    except Exception:
        payload = {}

    # Si el reloj está vacío (0 checadas), puede eliminarse directamente sin código ni contraseña
    if ctx["records_count"] <= 0:
        res = db.delete_clock_with_options(device_id, delete_records=False, delete_orphan_employees=False)
        return {"ok": True, "status": "success", "deleted_records": 0, "deleted_employees": 0}

    # Si el reloj tiene historial (>0 checadas): exclusivo OWNER + contraseña + código enviado al admin
    if not db.is_company_owner(user["id"], ctx["empresa_id"]):
        raise HTTPException(
            status_code=403,
            detail="Solo el administrador propietario de la empresa puede eliminar un reloj con historial."
        )

    password = str(payload.get("password") or "")
    code = str(payload.get("code") or "")
    delete_records = bool(payload.get("delete_records", False))
    delete_orphan_employees = bool(payload.get("delete_orphan_employees", False)) if delete_records else False

    if not db.verify_user_password_by_id(user["id"], password):
        raise HTTPException(status_code=401, detail="Contraseña del administrador incorrecta.")

    v_res = db.verify_clock_action_verification_code(
        owner_user_id=ctx["owner_user_id"],
        device_id=device_id,
        action="DELETE_CLOCK",
        code=code
    )
    if not v_res.get("ok"):
        raise HTTPException(status_code=400, detail=v_res.get("error") or "Código de verificación inválido.")

    res = db.delete_clock_with_options(
        device_id=device_id,
        delete_records=delete_records,
        delete_orphan_employees=delete_orphan_employees
    )
    return {
        "ok": True,
        "status": "success",
        "deleted_records": res["deleted_records"],
        "deleted_employees": res["deleted_employees"]
    }


