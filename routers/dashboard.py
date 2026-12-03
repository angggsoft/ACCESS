"""Resumen del dashboard (overview) y registro/consulta de checadas."""

import datetime
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.responses import FileResponse

import core.database as db
from routers.common import (
    CAPTURES_DIR,
    _enrich_area,
    _enrich_empleado,
    _list_enriched_devices_for_scope,
    require_rh_active,
)

router = APIRouter(tags=["Dashboard & Attendance"])

@router.get("/api/dashboard/overview")
async def api_dashboard_overview(
    request: Request,
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    period: str = "14d",
    user: Dict[str, Any] = Depends(require_rh_active)
):
    companies = db.get_user_companies(user["id"])
    target_comp = (
        next((c for c in companies if c["id"] == int(empresa_id)), None)
        if empresa_id else None
    ) or (companies[0] if companies else None)
    has_multi_branches = bool(target_comp and len(target_comp.get("sucursales", [])) > 1)
    is_all_branches = (sucursal_id == 0) or (sucursal_id is None and has_multi_branches)
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=is_all_branches
    )

    user_sub = db.get_user_subscription(user["id"])
    user_settings = db.get_all_settings(user["id"])

    if not emp_id:
        return {
            "status": "success",
            "companies": [],
            "active_empresa_id": None,
            "active_sucursal_id": None,
            "summary": {},
            "period_stats": {},
            "settings": user_settings,
            "subscription": user_sub,
            "recent_records": [],
            "devices": [],
            "relojes": [],
            "areas": [],
            "schedules": [],
            "horarios": [],
            "employees": [],
            "empleados": [],
            "company_employees": [],
            "company_areas": [],
            "company_schedules": [],
            "company_devices": []
        }

    summary = db.get_dashboard_summary(empresa_id=emp_id, sucursal_id=suc_id)
    records = db.list_checadas(limit=200 if is_all_branches else 100, empresa_id=emp_id, sucursal_id=suc_id)

    conn = db.get_conn()
    branch_rows = conn.execute("SELECT id, nombre FROM sucursales WHERE empresa_id = ?", (emp_id,)).fetchall()
    branches_map = {int(b["id"]): b["nombre"] for b in branch_rows}

    conds = ["empresa_id = ?"]
    params = [emp_id]
    if suc_id:
        conds.append("sucursal_id = ?")
        params.append(suc_id)
    w_sql = " AND ".join(conds)
    p_tup = tuple(params)

    default_tol = int(user_settings.get("tolerancia_minutos") or 10)
    resolver = db.build_schedule_resolver(conn, emp_id, suc_id, default_tol=default_tol)
    period_stats = db.get_dashboard_period_stats(empresa_id=emp_id, sucursal_id=suc_id, period=period, conn=conn)
    horarios = db.get_schedules_for_branch(emp_id, suc_id, include_custom=False, conn=conn)
    clk_cnt_rows = conn.execute(
        "SELECT reloj_id, COUNT(*) AS c FROM checadas WHERE empresa_id = ? AND reloj_id IS NOT NULL GROUP BY reloj_id",
        (emp_id,)
    ).fetchall()
    records_counts_map = {int(r["reloj_id"]): int(r["c"] or 0) for r in clk_cnt_rows}

    relojes = _list_enriched_devices_for_scope(conn, request, emp_id, suc_id, branches_map, records_counts_map)
    areas = [_enrich_area(r, conn, resolver, branches_map) for r in conn.execute(f"SELECT * FROM areas WHERE {w_sql} ORDER BY id ASC", p_tup).fetchall()]
    empleados = sorted(
        [_enrich_empleado(r, resolver, branches_map) for r in conn.execute(f"SELECT * FROM empleados WHERE {w_sql}", p_tup).fetchall()],
        key=lambda e: db._natural_code_sort_key(e.get("codigo_empleado"))
    )

    # Catálogos completos a nivel empresa para gestión cross-sucursal
    company_schedules = db.get_schedules_for_branch(emp_id, None, include_custom=False, conn=conn)
    company_devices = _list_enriched_devices_for_scope(conn, request, emp_id, None, branches_map, records_counts_map)
    company_areas = [
        _enrich_area(r, conn, resolver, branches_map)
        for r in conn.execute("SELECT * FROM areas WHERE empresa_id = ? ORDER BY id ASC", (emp_id,)).fetchall()
    ]
    company_employees = sorted(
        [
            _enrich_empleado(r, resolver, branches_map)
            for r in conn.execute("SELECT * FROM empleados WHERE empresa_id = ?", (emp_id,)).fetchall()
        ],
        key=lambda e: db._natural_code_sort_key(e.get("codigo_empleado"))
    )
    conn.close()

    return {
        "status": "success",
        "companies": companies,
        "active_empresa_id": emp_id,
        "active_sucursal_id": 0 if is_all_branches else suc_id,
        "summary": summary,
        "period_stats": period_stats,
        "settings": user_settings,
        "subscription": user_sub,
        "recent_records": records,
        "devices": relojes,
        "relojes": relojes,
        "areas": areas,
        "schedules": horarios,
        "horarios": horarios,
        "employees": empleados,
        "empleados": empleados,
        "company_employees": company_employees,
        "company_areas": company_areas,
        "company_schedules": company_schedules,
        "company_devices": company_devices
    }


@router.get("/api/v1/attendance/records")
@router.get("/api/attendance/records")
async def api_list_records(
    limit: int = 100,
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=(sucursal_id == 0)
    )
    records = db.list_checadas(limit=limit, empresa_id=emp_id, sucursal_id=suc_id)
    summary = db.get_dashboard_summary(empresa_id=emp_id, sucursal_id=suc_id)
    return {
        "status": "success",
        "count": len(records),
        "summary": summary,
        "records": records
    }


@router.post("/api/attendance/manual")
async def api_record_manual_attendance(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_no = str(payload.get("codigo_empleado", "")).strip()
    fecha_hora = str(payload.get("fecha_hora_evento", "")).strip()
    nota = str(payload.get("nota_incidencia", "")).strip()
    req_emp_id = payload.get("empresa_id")
    req_suc_id = payload.get("sucursal_id")

    if not emp_no:
        raise HTTPException(status_code=400, detail="El código de empleado es obligatorio.")
    if not fecha_hora:
        raise HTTPException(status_code=400, detail="La fecha y hora del evento son obligatorias.")

    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, req_suc_id)
    if req_suc_id in (None, "", "null"):
        conn_tmp = db.get_conn()
        emp_base = conn_tmp.execute(
            "SELECT sucursal_id FROM empleados WHERE empresa_id = ? AND codigo_empleado = ? LIMIT 1",
            (emp_id, emp_no)
        ).fetchone()
        conn_tmp.close()
        if emp_base and emp_base["sucursal_id"]:
            suc_id = int(emp_base["sucursal_id"])

    record = db.record_manual_checkin(
        emp_no=emp_no,
        fecha_hora=fecha_hora,
        nota_incidencia=nota or "Incidencia manual autorizada por RH",
        empresa_id=emp_id,
        sucursal_id=suc_id or 1
    )
    return {"status": "success", "record": record}


@router.get("/api/captures/{filename}")
async def api_get_capture_image(
    filename: str,
    user: Dict[str, Any] = Depends(require_rh_active),
):
    """Sirve capturas biométricas únicamente a usuarios autenticados con acceso a la empresa propietaria."""
    clean_name = (filename or "").strip()
    if (
        not clean_name
        or "/" in clean_name
        or "\\" in clean_name
        or ".." in clean_name
        or clean_name in (".", "..")
    ):
        raise HTTPException(status_code=400, detail="Nombre de archivo inválido.")

    captures_root = CAPTURES_DIR.resolve()
    target_path = (captures_root / clean_name).resolve()
    if target_path.parent != captures_root or not target_path.is_file():
        raise HTTPException(status_code=404, detail="Captura no encontrada.")

    conn = db.get_conn()
    try:
        row = conn.execute(
            "SELECT empresa_id FROM checadas WHERE foto_captura = ? LIMIT 1",
            (clean_name,),
        ).fetchone()
    finally:
        conn.close()

    if not row or not row["empresa_id"]:
        raise HTTPException(status_code=404, detail="Captura no asociada a ningún registro.")
    if not db.user_has_company_access(user["id"], int(row["empresa_id"])):
        raise HTTPException(status_code=403, detail="No tienes permiso para acceder a esta captura.")

    return FileResponse(
        target_path,
        headers={"Cache-Control": "private, max-age=3600"},
    )


