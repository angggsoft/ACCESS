"""Configuración de sucursal, correo SMTP, consultas/exportación de reportes y envíos."""

import asyncio
import csv
import datetime
import io
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.responses import Response

import config
import core.database as db
import core.mailer as mailer
from routers.common import MEXICO_TZ, detect_local_ip, get_server_base_url, require_rh_active

router = APIRouter(tags=["Settings & Reports"])

# --- CONFIGURACIÓN Y PREFERENCIAS ---

@router.get("/api/settings")
async def api_get_settings(
    request: Request,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    settings = db.get_all_settings(user["id"])
    base_srv = get_server_base_url(request)
    settings["local_ip"] = detect_local_ip()
    settings["webhook_port"] = config.PORT
    settings["webhook_url"] = f"{base_srv}/api/v1/webhooks/hikvision/{{webhook_token}}"
    return {"status": "success", "settings": settings}


@router.post("/api/settings")
async def api_update_settings(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    account_keys = {"operator_name", "operator_email", "operator_role", "operator_shift", "nombre", "email", "rol", "turno", "username", "new_password"}
    new_password = str(payload.get("new_password") or "").strip()
    req_email = str(payload.get("email") or payload.get("operator_email") or "").strip().lower()
    req_username = str(payload.get("username") or "").strip().lower()
    email_changed = bool(req_email and req_email != str(user.get("email") or "").strip().lower())
    username_changed = bool(req_username and req_username != str(user.get("username") or "").strip().lower())

    if new_password or email_changed or username_changed:
        current_password = str(payload.get("current_password") or "")
        if not current_password:
            raise HTTPException(
                status_code=400,
                detail="Ingresa tu contraseña actual para confirmar cambios en contraseña, correo o usuario."
            )
        if not db.verify_user_password(user["id"], current_password):
            raise HTTPException(status_code=400, detail="La contraseña actual es incorrecta.")
        if new_password and len(new_password) < 6:
            raise HTTPException(status_code=400, detail="La nueva contraseña debe tener al menos 6 caracteres.")

    settings_payload = {
        k: v for k, v in payload.items()
        if k not in ("username", "new_password", "current_password", "confirm_password")
    }
    if settings_payload:
        db.update_settings(settings_payload, user_id=user["id"])

    updated_user = None
    if any(k in payload for k in account_keys):
        res_acc = db.update_user_own_account(user["id"], payload)
        if not res_acc.get("ok"):
            raise HTTPException(status_code=400, detail=res_acc.get("error", "No se pudo actualizar la cuenta."))
        updated_user = res_acc["user"]

    return {
        "ok": True,
        "status": "success",
        "user": updated_user,
        "message": "Configuración guardada exitosamente"
    }


# --- CONFIGURACIÓN DE CORREO (SMTP) Y REPORTES ---

@router.get("/api/email/config")
async def api_get_email_config(user: Dict[str, Any] = Depends(require_rh_active)):
    cfg = db.get_email_config(mask_password=True, user_id=user["id"])
    return {"status": "success", "config": cfg}


@router.post("/api/email/config")
async def api_update_email_config(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    updated = db.update_email_config(payload, user_id=user["id"])
    return {"status": "success", "config": updated, "message": "Configuración de correo actualizada correctamente."}


@router.post("/api/email/test")
async def api_test_email(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    cfg = db.get_email_config(mask_password=False, user_id=user["id"])
    test_to = (payload.get("to_email") or "").strip()
    if not test_to:
        test_to = cfg.get("destinatario_default") or cfg.get("smtp_user")
    if not test_to or "@" not in test_to:
        raise HTTPException(status_code=400, detail="Debes indicar un correo destinatario válido para la prueba.")

    cfg_override = dict(cfg)
    if "smtp_host" in payload and payload.get("smtp_host"):
        for k, v in payload.items():
            if k == "smtp_password" and v == "••••••••":
                continue
            cfg_override[k] = v
    now_str = db.now_mexico().strftime("%d/%m/%Y %H:%M:%S")
    html_test = mailer.generate_test_email_html(
        smtp_host=(cfg_override.get("smtp_host") or "").strip(),
        sender_email=(cfg_override.get("remitente_email") or cfg_override.get("smtp_user") or "").strip(),
        recipient_email=test_to,
        now_str=now_str
    )
    res = await asyncio.to_thread(
        mailer.send_email_message,
        to_email=test_to,
        subject="ACCESS — Prueba de Conexión de Correo Exitosa",
        html_content=html_test,
        text_content=f"Prueba exitosa de conexión de correo desde ACCESS ({now_str}).",
        config_override=cfg_override
    )
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "Error al conectar con el servidor SMTP."))
    return {"status": "success", "message": res.get("message")}


@router.get("/api/reports/query")
async def api_query_report(
    type: str = "bitacora",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    employee_id: Optional[str] = None,
    area: Optional[str] = None,
    reloj: Optional[str] = None,
    status: Optional[str] = None,
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=(sucursal_id is None or sucursal_id == 0)
    )
    dataset = db.get_report_dataset(
        report_type=type,
        start_date=start_date,
        end_date=end_date,
        employee_id=employee_id,
        area=area,
        reloj=reloj,
        status_filter=status,
        empresa_id=emp_id,
        sucursal_id=suc_id
    )
    return {"status": "success", "report": dataset}


@router.get("/api/reports/export-contpaqi")
async def api_export_contpaqi(
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    area_nombre: Optional[str] = None,
    tipo_periodo: str = "Quincenal",
    numero_periodo: int = 1,
    ejercicio: int = 2026,
    concepto_falta: str = "Faltas injustificadas",
    concepto_retardo: str = "Retardos",
    concepto_extra: str = "Horas extras dobles",
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=(sucursal_id is None or sucursal_id == 0)
    )
    txt_content = db.generate_contpaqi_txt(
        empresa_id=emp_id,
        sucursal_id=suc_id,
        start_date=start_date,
        end_date=end_date,
        tipo_periodo=tipo_periodo,
        numero_periodo=numero_periodo,
        ejercicio=ejercicio,
        conceptos_map={
            "falta": concepto_falta,
            "retardo": concepto_retardo,
            "horas_extra": concepto_extra
        },
        area_nombre=area_nombre
    )
    try:
        txt_bytes = txt_content.encode("cp1252", errors="replace")
        media_type = "text/plain; charset=windows-1252"
    except Exception:
        txt_bytes = txt_content.encode("utf-8")
        media_type = "text/plain; charset=utf-8"

    filename = f"CONTPAQi_Incidencias_P{numero_periodo}.txt"
    return Response(
        content=txt_bytes,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


@router.post("/api/reports/send-email")
async def api_send_report_email(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    to_email = (payload.get("to_email") or "").strip()
    subject = (payload.get("subject") or "").strip()
    notes = (payload.get("notes") or "").strip()
    report_type = payload.get("report_type", "bitacora")
    start_date = payload.get("start_date")
    end_date = payload.get("end_date")
    employee_id = payload.get("employee_id")
    area = payload.get("area")
    reloj = payload.get("reloj")
    status_filter = payload.get("status")
    attach_csv = payload.get("attach_csv", True)

    req_suc_id = payload.get("sucursal_id")
    parsed_suc_id = int(req_suc_id) if req_suc_id not in (None, "", "null") else None
    emp_id, suc_id = db.resolve_user_scope(
        user["id"],
        payload.get("empresa_id"),
        parsed_suc_id,
        allow_all_branches=(parsed_suc_id is None or parsed_suc_id == 0)
    )

    cfg = db.get_email_config(mask_password=False, user_id=user["id"])
    if not to_email:
        to_email = cfg.get("destinatario_default")
    if not to_email:
        raise HTTPException(status_code=400, detail="Por favor indica un correo destinatario.")
    if not cfg.get("is_configured"):
        raise HTTPException(status_code=400, detail="El servidor de correo (SMTP) aún no ha sido configurado.")

    dataset = db.get_report_dataset(
        report_type=report_type,
        start_date=start_date,
        end_date=end_date,
        employee_id=employee_id,
        area=area,
        reloj=reloj,
        status_filter=status_filter,
        empresa_id=emp_id,
        sucursal_id=suc_id
    )

    report_title = dataset.get("title", "Reporte de Asistencia ACCESS")
    if not subject:
        today_fmt = db.today_mexico().strftime("%d/%m/%Y")
        subject = f"ACCESS — {report_title} ({today_fmt})"

    filter_parts = []
    if start_date and end_date:
        filter_parts.append(f"Periodo: {start_date} al {end_date}")
    else:
        filter_parts.append("Periodo: Todos los registros")
    filters_desc = " • ".join(filter_parts)

    summary_data = dataset.get("summary", {})
    kpis_list = [{"label": k.replace("_", " ").title(), "value": str(v), "hint": ""} for k, v in summary_data.items()]
    headers = dataset.get("headers", [])
    raw_data = dataset.get("data", [])
    table_rows = []

    if report_type == "bitacora":
        for r in raw_data:
            table_rows.append([
                str(r.get("id")), f"#{r.get('codigo_empleado')}", r.get("nombre", ""),
                r.get("area", ""), r.get("reloj_nombre", ""), r.get("metodo", ""),
                r.get("fecha_hora_display", ""), r.get("estatus_prenomina", "Válido")
            ])
    elif report_type == "empleados":
        for r in raw_data:
            table_rows.append([
                f"#{r.get('codigo_empleado')}", r.get("nombre", ""), r.get("area_nombre", ""),
                str(r.get("dias_asistidos", 0)), str(r.get("retardos", 0)), str(r.get("dias_incompletos", 0)),
                f"{r.get('horas_trabajadas', 0)} hrs", str(r.get("total_validas", 0)),
                str(r.get("total_rebotes", 0)), r.get("estatus", "")
            ])
    elif report_type == "relojes":
        for r in raw_data:
            table_rows.append([
                r.get("nombre", ""), r.get("ip", ""), r.get("modelo", ""), r.get("ubicacion", ""),
                str(r.get("total_eventos_periodo", 0)), str(r.get("validas", 0)), str(r.get("rebotes", 0)),
                str(r.get("usuarios_distintos", 0)), r.get("ultimo_envio") or r.get("ultima_actividad") or "Sin envíos"
            ])
    else:
        for r in raw_data:
            table_rows.append([
                r.get("codigo", ""), r.get("nombre", ""), r.get("responsable", ""), r.get("turno", ""),
                r.get("horario", ""), str(r.get("plantilla", 0)), str(r.get("colaboradores_presentes", 0)),
                f"{r.get('cobertura_pct', 0)}%", str(r.get("total_validas", 0))
            ])

    html_email = mailer.generate_report_html(
        report_title=report_title,
        filters_desc=filters_desc,
        summary_kpis=kpis_list,
        headers=headers,
        rows=table_rows,
        notes=notes
    )

    attachment_bytes = None
    attachment_filename = None
    if attach_csv:
        csv_buffer = io.StringIO()
        csv_writer = csv.writer(csv_buffer)
        csv_writer.writerow(headers)
        clean_tag_re = re.compile(r'<[^>]+>')
        for row in table_rows:
            csv_writer.writerow([clean_tag_re.sub('', str(cell)) for cell in row])
        attachment_bytes = ("\ufeff" + csv_buffer.getvalue()).encode("utf-8")
        attachment_filename = f"reporte_{report_type}_{db.today_mexico().strftime('%Y%m%d')}.csv"

    res = await asyncio.to_thread(
        mailer.send_email_message,
        to_email=to_email,
        subject=subject,
        html_content=html_email,
        text_content=f"{report_title}\n{filters_desc}",
        attachment_filename=attachment_filename,
        attachment_bytes=attachment_bytes,
        config_override=cfg
    )
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "Error al enviar el reporte por correo."))
    return {"status": "success", "message": f"Reporte enviado con éxito a {to_email}."}


def _resolve_dashboard_period_meta(period: str) -> Dict[str, Any]:
    """Mapea la clave de periodo del Dashboard Inicio a etiquetas, fechas y días de serie."""
    today = db.today_mexico()
    today_str = today.strftime("%Y-%m-%d")
    p = (period or "14d").strip().lower()
    if p not in ("hoy", "7d", "14d", "30d", "mes", "all"):
        p = "14d"

    labels = {
        "hoy": "Hoy",
        "7d": "Últimos 7 días",
        "14d": "Últimos 14 días",
        "30d": "Últimos 30 días",
        "mes": "Este mes",
        "all": "Todo el historial"
    }
    start_date = db._resolve_period_cutoff(p, today=today)
    end_date = today_str if start_date else None

    if p == "hoy":
        date_range_label = today_str
        chart_days = 1
    elif start_date:
        date_range_label = f"{start_date} al {end_date}"
        chart_days = 7 if p == "7d" else 14
    else:
        date_range_label = "Histórico completo"
        chart_days = 14

    return {
        "period_key": p,
        "label": labels[p],
        "start_date": start_date,
        "end_date": end_date,
        "date_range_label": date_range_label,
        "chart_days": chart_days
    }


@router.post("/api/dashboard/send-period-report")
async def api_send_dashboard_period_report(
    payload: Dict[str, Any] = Body(default={}),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    period = str(payload.get("period") or "14d").strip().lower()
    to_email = (payload.get("to_email") or "").strip()
    subject = (payload.get("subject") or "").strip()
    notes = (payload.get("notes") or "").strip()
    attach_csv = bool(payload.get("attach_csv", True))

    companies = db.get_user_companies(user["id"])
    req_emp_id = payload.get("empresa_id")
    target_comp = (
        next((c for c in companies if c["id"] == int(req_emp_id)), None)
        if req_emp_id not in (None, "", "null") else None
    ) or (companies[0] if companies else None)

    req_suc_id = payload.get("sucursal_id")
    parsed_suc_id = int(req_suc_id) if req_suc_id not in (None, "", "null") else None
    has_multi_branches = bool(target_comp and len(target_comp.get("sucursales", [])) > 1)
    is_all_branches = (parsed_suc_id == 0) or (parsed_suc_id is None and has_multi_branches)

    emp_id, suc_id = db.resolve_user_scope(
        user["id"],
        req_emp_id,
        parsed_suc_id,
        allow_all_branches=is_all_branches
    )
    if not emp_id or not target_comp:
        raise HTTPException(status_code=400, detail="No hay una empresa activa para generar el reporte.")

    cfg = db.get_email_config(mask_password=False, user_id=user["id"])
    if not to_email:
        to_email = (cfg.get("destinatario_default") or "").strip()
    if not to_email or "@" not in to_email:
        raise HTTPException(status_code=400, detail="Por favor indica un correo destinatario válido.")
    if not cfg.get("is_configured"):
        raise HTTPException(status_code=400, detail="El servidor de correo (SMTP) aún no ha sido configurado.")

    period_meta = _resolve_dashboard_period_meta(period)
    summary = db.get_dashboard_summary(empresa_id=emp_id, sucursal_id=suc_id)
    period_stats = db.get_dashboard_period_stats(
        empresa_id=emp_id,
        sucursal_id=suc_id,
        period=period_meta["period_key"]
    )
    emp_report = db.get_report_dataset(
        report_type="empleados",
        start_date=period_meta["start_date"],
        end_date=period_meta["end_date"],
        empresa_id=emp_id,
        sucursal_id=suc_id
    )

    company_name = target_comp.get("nombre") or "Empresa"
    if suc_id is None:
        branch_scope_label = "Todas las sucursales"
    else:
        suc_obj = next((s for s in target_comp.get("sucursales", []) if int(s["id"]) == int(suc_id)), None)
        branch_scope_label = suc_obj.get("nombre") if suc_obj else "Sucursal"

    today = db.today_mexico()
    daily_counts = period_stats.get("daily_counts") or {}
    daily_series = []
    for offset in range(period_meta["chart_days"] - 1, -1, -1):
        d_str = (today - datetime.timedelta(days=offset)).strftime("%Y-%m-%d")
        daily_series.append({"day": d_str, "count": int(daily_counts.get(d_str, 0))})

    emp_summary = emp_report.get("summary") or {}
    employee_rows = emp_report.get("data") or []
    total_employees = int(summary.get("total_empleados") or len(employee_rows))
    present_employees = int(period_stats.get("present_employees") or 0)
    coverage_pct = round((present_employees / total_employees) * 100, 1) if total_employees > 0 else 0.0

    kpis = {
        "valid_checkins": int(period_stats.get("valid_checkins") or 0),
        "total_checkins": int(period_stats.get("total_checkins") or 0),
        "present_employees": present_employees,
        "total_employees": total_employees,
        "coverage_pct": coverage_pct,
        "total_retardos": int(emp_summary.get("total_retardos") or 0),
        "total_faltas": int(emp_summary.get("total_faltas") or 0),
        "total_incompletos": int(emp_summary.get("total_incompletos") or 0),
        "total_horas": emp_summary.get("total_horas_trabajadas", 0),
        "relojes_online": int(summary.get("relojes_online") or 0),
        "relojes_total": int(summary.get("total_relojes") or 0)
    }

    if not subject:
        subject = f"ACCESS — Reporte de Asistencia ({period_meta['label']}) · {company_name} ({branch_scope_label})"

    by_branch = period_stats.get("by_branch") or []
    html_email = mailer.generate_dashboard_summary_email_html(
        company_name=company_name,
        branch_scope_label=branch_scope_label,
        period_label=period_meta["label"],
        date_range_label=period_meta["date_range_label"],
        kpis=kpis,
        by_branch=by_branch,
        daily_series=daily_series,
        employee_rows=employee_rows,
        notes=notes,
        has_csv_attachment=attach_csv
    )
    text_email = mailer.generate_dashboard_summary_email_text(
        company_name=company_name,
        branch_scope_label=branch_scope_label,
        period_label=period_meta["label"],
        date_range_label=period_meta["date_range_label"],
        kpis=kpis,
        by_branch=by_branch,
        employee_rows=employee_rows,
        notes=notes
    )

    attachment_bytes = None
    attachment_filename = None
    if attach_csv:
        csv_headers = [
            "ID", "Colaborador", "Sucursal Base", "Área", "Horario",
            "Días Asistidos", "Retardos", "Faltas", "Días Incompletos",
            "Horas Trabajadas", "Checadas Válidas", "Rebotes", "Estatus"
        ]
        csv_buffer = io.StringIO()
        csv_writer = csv.writer(csv_buffer)
        csv_writer.writerow(csv_headers)
        for r in employee_rows:
            csv_writer.writerow([
                f"#{r.get('codigo_empleado', '')}",
                r.get("nombre", ""),
                r.get("sucursal_base_nombre", ""),
                r.get("area_nombre", ""),
                r.get("horario_esperado") or r.get("turno", ""),
                r.get("dias_asistidos", 0),
                r.get("retardos", 0),
                r.get("faltas", 0),
                r.get("dias_incompletos", 0),
                r.get("horas_trabajadas", 0),
                r.get("total_validas", 0),
                r.get("total_rebotes", 0),
                r.get("estatus", "")
            ])
        attachment_bytes = ("\ufeff" + csv_buffer.getvalue()).encode("utf-8")
        attachment_filename = f"reporte_inicio_{period_meta['period_key']}_{today.strftime('%Y%m%d')}.csv"

    res = await asyncio.to_thread(
        mailer.send_email_message,
        to_email=to_email,
        subject=subject,
        html_content=html_email,
        text_content=text_email,
        attachment_filename=attachment_filename,
        attachment_bytes=attachment_bytes,
        config_override=cfg
    )
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "Error al enviar el reporte por correo."))
    return {"status": "success", "message": f"Reporte ({period_meta['label']}) enviado con éxito a {to_email}."}

