"""
Utilidades compartidas, constantes, guards de autenticación/roles y serializadores
utilizados por los routers de ACCESS.
"""

import datetime
import socket
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any, Deque, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

from fastapi import Depends, HTTPException, Request, status

import config
import core.database as db

BASE_DIR = Path(__file__).resolve().parent.parent
TEMPLATES_DIR = BASE_DIR / "templates"
ASSETS_DIR = BASE_DIR / "assets"
CAPTURES_DIR = BASE_DIR / "captures"
CAPTURES_DIR.mkdir(exist_ok=True)

VALID_SUB_EVENT_TYPES = {75, 104, 38, 1, 9, 181}
ZK_VERIFY_TO_SUB_EVENT = {
    1: 38,   # Huella
    15: 75,  # Rostro
    2: 1,    # Tarjeta / Badge
    4: 1,    # Tarjeta RFID
    0: 9,    # PIN / Password
    3: 9     # PIN / Password
}

MEXICO_TZ = ZoneInfo("America/Mexico_City")


def normalize_zkteco_timestamp(ts_raw: str) -> str:
    """Interpreta timestamps locales ZKTeco en America/Mexico_City y retorna ISO-8601 con offset."""
    clean = (ts_raw or "").strip()
    if not clean:
        return datetime.datetime.now(MEXICO_TZ).isoformat(timespec="seconds")
    try:
        normalized = clean.replace("Z", "+00:00")
        dt = datetime.datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=MEXICO_TZ)
        else:
            dt = dt.astimezone(MEXICO_TZ)
        return dt.isoformat(timespec="seconds")
    except ValueError:
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y/%m/%d %H:%M:%S"):
            try:
                dt = datetime.datetime.strptime(clean[:19], fmt).replace(tzinfo=MEXICO_TZ)
                return dt.isoformat(timespec="seconds")
            except ValueError:
                continue
        return datetime.datetime.now(MEXICO_TZ).isoformat(timespec="seconds")


def safe_int(val) -> int:
    if val is None or val == "":
        return 0
    val_str = str(val).strip()
    try:
        return int(val_str, 0)
    except (ValueError, TypeError):
        try:
            return int(val_str, 16)
        except Exception:
            return 0


def detect_local_ip(target_ip: str = config.HIK_HOST) -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect((target_ip or "8.8.8.8", 80))
        ip = s.getsockname()[0]
    except Exception:
        ip = "127.0.0.1"
    finally:
        s.close()
    return ip


def get_server_base_url(request: Optional[Request] = None) -> str:
    """Obtiene la URL pública (ej. https://access.com en Railway) o la URL IP local en desarrollo."""
    if config.PUBLIC_BASE_URL:
        return config.PUBLIC_BASE_URL
    if request:
        proto = request.headers.get("x-forwarded-proto") or request.url.scheme or "http"
        host = request.headers.get("x-forwarded-host") or request.headers.get("host") or ""
        if host and not host.startswith("localhost") and not host.startswith("127.0.0.1"):
            return f"{proto}://{host}"
    local_ip = detect_local_ip()
    return f"http://{local_ip}:{config.PORT}"


# ==========================================
# RATE LIMITING (VENTANA DESLIZANTE EN MEMORIA)
# ==========================================


class SlidingWindowRateLimiter:
    """Limitador de tasa por clave usando ventana deslizante thread-safe."""

    def __init__(self) -> None:
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, max_requests: int, window_seconds: int) -> Tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._buckets[key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - q[0])) + 1)
                return False, retry_after
            q.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()


def reset_rate_limits() -> None:
    """Limpia todos los contadores del rate limiter (útil en pruebas)."""
    rate_limiter.reset()


def get_client_ip(request: Optional[Request]) -> str:
    """Obtiene la IP del cliente considerando cabeceras de proxy."""
    if not request:
        return "unknown"
    forwarded = (request.headers.get("x-forwarded-for") or "").strip()
    if forwarded:
        first_ip = forwarded.split(",")[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def enforce_rate_limit(
    request: Optional[Request],
    bucket: str,
    max_requests: int,
    window_seconds: int,
    extra_key: str = "",
) -> None:
    """Aplica límite de intentos y lanza HTTP 429 con Retry-After si se excede."""
    ip = get_client_ip(request)
    suffix = f":{extra_key.strip().lower()}" if extra_key else ""
    key = f"{bucket}:{ip}{suffix}"
    allowed, retry_after = rate_limiter.check(key, max_requests, window_seconds)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Por favor espera {retry_after} segundos antes de intentarlo de nuevo.",
            headers={"Retry-After": str(retry_after)},
        )


# ==========================================
# GUARDS DE AUTENTICACIÓN, ROLES Y PRIVACIDAD CONFIDENCIAL
# ==========================================

def require_auth(request: Request) -> Dict[str, Any]:
    """Valida que exista una sesión iniciada."""
    token = request.cookies.get("access_session")
    if not token:
        auth_hdr = request.headers.get("Authorization", "").strip()
        if auth_hdr.startswith("Bearer "):
            token = auth_hdr.replace("Bearer ", "").strip()
        elif auth_hdr:
            token = auth_hdr

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesión no iniciada o token ausente. Por favor inicie sesión."
        )

    user = db.get_user_from_session(token)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesión no válida o expirada. Por favor inicie sesión nuevamente."
        )
    return user


def require_rh_active(user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    """
    Guard de Seguridad Confidencial para Rutas de Empresa / Sucursal / Relojes / Empleados:
    1. Bloquea estrictamente al Administrador SaaS (`ADMIN_SAAS`) con 403 Forbidden para garantizar
       la privacidad de la información de cada empresa.
    2. Verifica que el usuario `CLIENTE_RH` cuente con una suscripción ACTIVA y vigente.
    """
    if user.get("role_type") == "ADMIN_SAAS":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Privacidad Protegida: El Administrador de Suscripciones no tiene acceso a la información confidencial de empresas, sucursales, empleados ni relojes checadores."
        )
    sub = user.get("subscription") or {}
    if not sub.get("is_active"):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Suscripción {sub.get('estado', 'INACTIVA')}: Tu suscripción venció el {sub.get('fecha_vencimiento', 'N/A')}. Contacta al administrador para renovarla."
        )
    return user


def require_saas_admin(user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    """
    Guard exclusivo para el Usuario Administrador (`ADMIN_SAAS`).
    Solo permite gestionar usuarios y suscripciones.
    """
    if user.get("role_type") != "ADMIN_SAAS":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acceso denegado: Se requieren privilegios de Administrador de Suscripciones."
        )
    return user



# ==========================================
# DASHBOARD, CHECADAS, RELOJES, EMPLEADOS Y ÁREAS (SCOPED POR EMPRESA Y SUCURSAL)
# ==========================================

def _enrich_reloj(
    r: Any,
    request: Optional[Request] = None,
    branches_map: Optional[Dict[int, str]] = None,
    records_counts_map: Optional[Dict[int, int]] = None,
    routing_summaries: Optional[Dict[int, Dict[str, Any]]] = None
) -> Dict[str, Any]:
    d = dict(r)
    shared_meta = d.pop("_shared_meta", None)
    base_srv = get_server_base_url(request)
    marca = (d.get("marca") or "HIKVISION").strip().upper()
    token = d.get("webhook_token") or "hik_default"
    d["marca"] = marca
    d["serial"] = d.get("serie") or ("ZK-SN-PENDIENTE" if marca == "ZKTECO" else "DS-K1T320MFWX-B")
    d["red"] = d.get("red_tipo") or ("ADMS Cloud Push (/iclock)" if marca == "ZKTECO" else "Wi-Fi / Cloud Push")
    if marca == "ZKTECO":
        d["webhook_path"] = "/iclock/cdata"
        d["webhook_url"] = f"{base_srv}/iclock/cdata?SN={d.get('serie') or ''}"
    else:
        d["webhook_path"] = f"/api/v1/webhooks/hikvision/{token}"
        d["webhook_url"] = f"{base_srv}/api/v1/webhooks/hikvision/{token}"
    d["ultimo_contacto"] = d.get("ultima_sincronizacion") or "Sin actualizaciones"
    d["es_compartido"] = bool(int(d.get("es_compartido") or 0))
    d["politica_no_asignados"] = str(d.get("politica_no_asignados") or "EMPRESA_BASE").strip().upper()

    if shared_meta:
        d["is_shared_readonly"] = True
        d["owner_empresa_nombre"] = shared_meta.get("owner_empresa_nombre", "Empresa Principal")
        d["assigned_ids"] = shared_meta.get("assigned_ids", [])
        d["assigned_ids_count"] = int(shared_meta.get("assigned_ids_count") or 0)
        d["sucursal_nombre"] = shared_meta.get("dest_sucursal_nombre") or (
            branches_map.get(int(shared_meta.get("dest_sucursal_id") or 0), "") if branches_map else ""
        )
        # No exponer credenciales/token de enlace a empresas secundarias en solo lectura
        d["webhook_token"] = ""
        d["webhook_url"] = ""
    else:
        d["is_shared_readonly"] = False
        if branches_map is not None:
            d["sucursal_nombre"] = branches_map.get(int(d.get("sucursal_id") or 0), "")
        r_sum = (routing_summaries or {}).get(int(d.get("id") or 0))
        d["shared_companies_count"] = int(r_sum["shared_companies_count"]) if r_sum else 0
        d["shared_ids_count"] = int(r_sum["shared_ids_count"]) if r_sum else 0
        d["shared_companies_summary"] = r_sum["shared_companies_summary"] if r_sum else []

    if records_counts_map is not None:
        real_cnt = int(records_counts_map.get(int(d.get("id") or 0), 0))
        d["records_count"] = real_cnt
        d["total_eventos"] = real_cnt
    else:
        d["records_count"] = int(d.get("total_eventos") or 0)
    return d


def _list_enriched_devices_for_scope(
    conn: Any,
    request: Optional[Request],
    emp_id: int,
    suc_id: Optional[int],
    branches_map: Dict[int, str],
    records_counts_map: Dict[int, int]
) -> List[Dict[str, Any]]:
    conds = ["empresa_id = ?"]
    params: List[Any] = [emp_id]
    if suc_id:
        conds.append("sucursal_id = ?")
        params.append(suc_id)
    own_rows = conn.execute(
        f"SELECT * FROM relojes WHERE {' AND '.join(conds)} ORDER BY id ASC",
        tuple(params)
    ).fetchall()
    own_ids = [int(r["id"]) for r in own_rows]
    routing_summaries = db.get_clock_routing_summaries(own_ids, conn=conn)
    enriched = [
        _enrich_reloj(r, request, branches_map, records_counts_map, routing_summaries)
        for r in own_rows
    ]
    shared_rows = db.get_shared_clocks_for_scope(emp_id, suc_id, conn=conn)
    for sr in shared_rows:
        enriched.append(_enrich_reloj(sr, request, branches_map, records_counts_map))
    return enriched


def _enrich_empleado(
    e: Any,
    resolver: Optional[Dict[str, Any]] = None,
    branches_map: Optional[Dict[int, str]] = None
) -> Dict[str, Any]:
    d = dict(e)
    d["area"] = d.get("area_nombre") or "General"
    d["codigo_contpaqi"] = d.get("codigo_contpaqi") or ""
    d["sin_nombre"] = db.is_default_employee_name(d.get("nombre"), d.get("codigo_empleado"))
    d["horario_id"] = d.get("horario_id")
    suc_id_val = d.get("sucursal_id")
    if branches_map is not None:
        d["sucursal_base_nombre"] = branches_map.get(int(suc_id_val or 0), "Sin sucursal")
    if resolver is not None:
        sched = db.resolve_employee_schedule(
            resolver,
            emp_code=str(d.get("codigo_empleado")),
            area_name=d["area"],
            emp_horario_id=d.get("horario_id")
        )
        d["horario_origen"] = sched["origen"]
        d["horario_efectivo_id"] = sched["horario_id"]
        d["horario_nombre"] = sched["horario_nombre"]
        d["horario_resumen"] = sched["resumen_corto"]
        d["horario_detalle"] = sched["resumen_detalle"]
        d["horario_es_mixto"] = sched["es_mixto"]
        d["horario_tolerancia_min"] = sched["tolerancia_min"]
        d["comida_activa"] = bool(sched.get("comida_activa"))
        d["comida_modo"] = sched.get("comida_modo", "duracion")
        d["comida_inicio"] = sched.get("comida_inicio", "14:00")
        d["comida_fin"] = sched.get("comida_fin", "15:00")
        d["comida_duracion_min"] = int(sched.get("comida_duracion_min") or 60)
        d["comida_tolerancia_min"] = int(sched.get("comida_tolerancia_min") if sched.get("comida_tolerancia_min") is not None else 10)
        d["comida_resumen"] = sched.get("comida_resumen", "")
        d["turno"] = db.clean_turno_label(d.get("turno"), sched)
        d["horario_bloques"] = [
            {
                "dia_semana": b["dia_semana"],
                "hora_entrada": b["hora_entrada"],
                "hora_salida": b["hora_salida"],
                "tolerancia_min": b.get("tolerancia_min")
            }
            for b in sched.get("bloques", [])
        ]
    return d


def _enrich_area(
    a: Any,
    conn: db.DualConnection,
    resolver: Optional[Dict[str, Any]] = None,
    branches_map: Optional[Dict[int, str]] = None
) -> Dict[str, Any]:
    d = dict(a)
    if branches_map is not None:
        d["sucursal_nombre"] = branches_map.get(int(d.get("sucursal_id") or 0), "")
    sched = None
    if resolver is not None:
        raw_hid = d.get("horario_id")
        if raw_hid is not None and int(raw_hid) in resolver["schedules_by_id"]:
            sched = resolver["schedules_by_id"][int(raw_hid)]
        else:
            sched = db.resolve_employee_schedule(resolver, area_name=d.get("nombre"))

    if sched and sched.get("bloques"):
        first_day = sorted(sched["bloques_por_dia"].keys())[0]
        first_day_blocks = sched["bloques_por_dia"][first_day]
        d["hora_entrada"] = first_day_blocks[0]["hora_entrada_str"]
        d["hora_salida"] = first_day_blocks[-1]["hora_salida_str"]
        d["horario"] = sched["resumen_corto"]
        d["dias_laborales"] = sched["dias_laborales_str"] or d.get("dias_laborales") or "1,2,3,4,5"
        d["tolerancia_min"] = sched["tolerancia_min"]
        d["horario_id"] = sched.get("id") or d.get("horario_id")
        d["horario_nombre"] = sched.get("nombre") or (d.get("turno") or "Estándar")
        d["horario_resumen"] = sched["resumen_corto"]
        d["horario_detalle"] = sched["resumen_detalle"]
        d["horario_es_mixto"] = sched["es_mixto"]
        d["horario_bloques"] = sched["bloques"]
        d["horas_semanales"] = sched["horas_semanales"]
        d["comida_activa"] = bool(sched.get("comida_activa"))
        d["comida_modo"] = sched.get("comida_modo", "duracion")
        d["comida_inicio"] = sched.get("comida_inicio", "14:00")
        d["comida_fin"] = sched.get("comida_fin", "15:00")
        d["comida_duracion_min"] = int(sched.get("comida_duracion_min") or 60)
        d["comida_tolerancia_min"] = int(sched.get("comida_tolerancia_min") if sched.get("comida_tolerancia_min") is not None else 10)
        d["comida_resumen"] = sched.get("comida_resumen", "")
    else:
        horario = d.get("horario") or "08:00 - 17:00"
        parts = [p.strip() for p in horario.split("-")]
        d["hora_entrada"] = parts[0] if len(parts) >= 1 else "08:00"
        d["hora_salida"] = parts[1] if len(parts) >= 2 else "17:00"
        d["dias_laborales"] = d.get("dias_laborales") or "1,2,3,4,5"
        d["horario_id"] = d.get("horario_id")
        d["horario_nombre"] = d.get("turno") or "Estándar"
        d["horario_resumen"] = horario
        d["horario_detalle"] = ""
        d["horario_es_mixto"] = False
        d["horario_bloques"] = []
        d["horas_semanales"] = 0.0
        d["comida_activa"] = False
        d["comida_modo"] = "duracion"
        d["comida_inicio"] = "14:00"
        d["comida_fin"] = "15:00"
        d["comida_duracion_min"] = 60
        d["comida_tolerancia_min"] = 10
        d["comida_resumen"] = ""

    d["prefijo_id"] = (d.get("prefijo_id") or "").strip()
    d["reloj_asignado"] = d.get("ubicacion") or "Sucursal Activa"
    emp_ctx_id = int(d.get("empresa_id") or 1)

    raw_mgr_id = d.get("responsable_empleado_id")
    mgr_id = int(raw_mgr_id) if raw_mgr_id is not None and str(raw_mgr_id).strip() != "" else None
    d["responsable_empleado_id"] = mgr_id
    d["responsable_empleado"] = None
    if mgr_id is not None:
        mgr_row = conn.execute(
            """
            SELECT id, codigo_empleado, nombre, puesto, sucursal_id, estado
            FROM empleados
            WHERE id = ? AND empresa_id = ?
            """,
            (mgr_id, emp_ctx_id)
        ).fetchone()
        if mgr_row:
            d["responsable_empleado"] = {
                "id": int(mgr_row["id"]),
                "codigo_empleado": (mgr_row["codigo_empleado"] or "").strip(),
                "nombre": (mgr_row["nombre"] or "").strip(),
                "puesto": (mgr_row["puesto"] or "Colaborador").strip() or "Colaborador",
                "sucursal_id": int(mgr_row["sucursal_id"] or 1),
                "estado": (mgr_row["estado"] or "ACTIVO").strip().upper()
            }
            if not (d.get("responsable") or "").strip() or (d.get("responsable") or "").strip().lower() == "por asignar":
                d["responsable"] = d["responsable_empleado"]["nombre"]
        else:
            d["responsable_empleado_id"] = None

    raw_parent_id = d.get("area_padre_id")
    parent_id = int(raw_parent_id) if raw_parent_id is not None and str(raw_parent_id).strip() != "" else None
    d["area_padre_id"] = parent_id
    d["area_padre_nombre"] = ""
    if parent_id is not None:
        parent_row = conn.execute(
            "SELECT id, nombre, codigo FROM areas WHERE id = ? AND empresa_id = ?",
            (parent_id, emp_ctx_id)
        ).fetchone()
        if parent_row:
            d["area_padre_nombre"] = (parent_row["nombre"] or "").strip()
        else:
            d["area_padre_id"] = None

    cnt = conn.execute(
        "SELECT COUNT(*) as cnt FROM empleados WHERE empresa_id = ? AND sucursal_id = ? AND area_nombre = ?",
        (d.get("empresa_id", 1), d.get("sucursal_id", 1), d.get("nombre", ""))
    ).fetchone()["cnt"]
    d["empleados_count"] = cnt
    d["total_empleados"] = cnt
    return d


