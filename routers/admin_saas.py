"""Panel Super-Admin SaaS: usuarios, aprobaciones, suscripciones y correo del sistema."""

import asyncio
import datetime
from typing import Any, Dict

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status

import config
import core.database as db
import core.mailer as mailer
from routers.common import get_server_base_url, require_saas_admin

router = APIRouter(tags=["Admin SaaS"])

@router.get("/api/admin/users")
async def api_admin_list_users(admin_user: Dict[str, Any] = Depends(require_saas_admin)):
    """Devuelve únicamente la lista de usuarios RH y sus suscripciones (sin datos confidenciales de empresas)."""
    users = db.admin_list_users_and_subscriptions()
    total_users = len(users)
    activas = sum(1 for u in users if u["subscription"].get("is_active"))
    vencidas = sum(1 for u in users if u["subscription"].get("estado") == "VENCIDA")
    suspendidas = sum(1 for u in users if u["subscription"].get("estado") == "SUSPENDIDA")
    pendientes_aprobacion = sum(1 for u in users if u.get("estado_aprobacion") == "PENDIENTE")
    total_relojes_contratados = sum(u["subscription"].get("max_relojes", 0) for u in users)
    total_relojes_activos = sum(u.get("relojes_vinculados_count", 0) for u in users)
    return {
        "status": "success",
        "kpis": {
            "total_usuarios_rh": total_users,
            "suscripciones_activas": activas,
            "suscripciones_vencidas": vencidas,
            "suscripciones_suspendidas": suspendidas,
            "pendientes_aprobacion": pendientes_aprobacion,
            "total_relojes_contratados": total_relojes_contratados,
            "total_relojes_activos": total_relojes_activos
        },
        "users": users
    }


@router.post("/api/admin/users")
async def api_admin_create_user(
    payload: Dict[str, Any] = Body(...),
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    res = db.admin_create_rh_user(payload)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "Error al crear usuario RH."))
    return {"status": "success", "user_id": res["user_id"], "message": "Cuenta de usuario RH y suscripción creadas correctamente."}


@router.post("/api/admin/users/{target_user_id}/approve")
async def api_admin_approve_user(
    request: Request,
    target_user_id: int,
    payload: Dict[str, Any] = Body(default={}),
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    res = db.admin_approve_user(target_user_id, payload or {})
    if not res.get("ok"):
        raise HTTPException(status_code=404, detail=res.get("error", "Usuario RH no encontrado."))

    u = res["user"]
    email_sent = False
    sys_cfg = db.get_system_email_config(mask_password=False)
    if sys_cfg.get("is_configured") and u.get("email") and "@" in u["email"]:
        try:
            base_url = config.PUBLIC_BASE_URL or str(request.base_url).rstrip("/")
            login_url = f"{base_url}/login" if base_url else ""
            html_body = mailer.generate_account_approved_html(
                user_name=u["nombre"],
                user_email=u["email"],
                plan=u["plan"],
                fecha_vencimiento=u["fecha_vencimiento"],
                login_url=login_url
            )
            text_body = (
                f"Hola {u['nombre']},\n\n"
                f"Tu cuenta en ACCESS ha sido aprobada por el administrador.\n"
                f"Ya puedes iniciar sesión con tu correo ({u['email']}) en {login_url or 'ACCESS'}."
            )
            mail_res = await asyncio.to_thread(
                mailer.send_email_message,
                to_email=u["email"],
                subject="ACCESS — Tu cuenta ha sido aprobada",
                html_content=html_body,
                text_content=text_body,
                config_override=sys_cfg
            )
            email_sent = bool(mail_res.get("ok"))
        except Exception:
            email_sent = False

    return {
        "status": "success",
        "message": f"Cuenta de {u['nombre']} aprobada y activada correctamente.",
        "email_sent": email_sent
    }


@router.post("/api/admin/users/{target_user_id}/reject")
async def api_admin_reject_user(
    target_user_id: int,
    payload: Dict[str, Any] = Body(default={}),
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    motivo = str((payload or {}).get("motivo") or "").strip()
    res = db.admin_reject_user(target_user_id, motivo)
    if not res.get("ok"):
        raise HTTPException(status_code=404, detail=res.get("error", "Usuario RH no encontrado."))
    return {"status": "success", "message": "Solicitud de registro rechazada."}


@router.get("/api/public/email-cid/{cid}.png")
async def api_public_email_cid_image(cid: str):
    """Sirve en PNG los logos e íconos de plantillas de correo para envíos vía API HTTP (Brevo/Resend)."""
    png_bytes = mailer.get_email_cid_png_bytes(cid)
    if not png_bytes:
        raise HTTPException(status_code=404, detail="Imagen no encontrada.")
    return Response(
        content=png_bytes,
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=86400"}
    )


@router.get("/api/admin/email/config")
async def api_admin_get_email_config(admin_user: Dict[str, Any] = Depends(require_saas_admin)):
    return {
        "status": "success",
        "config": db.get_system_email_config(mask_password=True),
        "admin_notification_email": db.get_admin_notification_email()
    }


@router.post("/api/admin/email/config")
async def api_admin_update_email_config(
    payload: Dict[str, Any] = Body(...),
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    updated = db.update_email_config(payload, user_id=None)
    return {
        "status": "success",
        "config": updated,
        "admin_notification_email": db.get_admin_notification_email(),
        "message": "Configuración de correo del sistema guardada correctamente."
    }


@router.post("/api/admin/email/test")
async def api_admin_test_email(
    request: Request,
    payload: Dict[str, Any] = Body(default={}),
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    cfg = db.get_system_email_config(mask_password=False)
    cfg_override = dict(cfg)
    for k, v in (payload or {}).items():
        if k in ("to_email", "template_type"):
            continue
        if k == "smtp_password" and v == "••••••••":
            continue
        if v is not None:
            cfg_override[k] = v

    test_to = (
        (payload or {}).get("to_email")
        or cfg_override.get("destinatario_default")
        or cfg_override.get("smtp_user")
        or db.get_admin_notification_email()
    ).strip()
    if not test_to or "@" not in test_to:
        raise HTTPException(status_code=400, detail="Debes indicar un correo destinatario válido para la prueba.")

    template_type = str((payload or {}).get("template_type") or "test").strip().lower()
    now_str = datetime.datetime.now().strftime("%d/%m/%Y %H:%M:%S")
    base_url = config.PUBLIC_BASE_URL or str(request.base_url).rstrip("/")
    sender_email = (cfg_override.get("remitente_email") or cfg_override.get("smtp_user") or "").strip()

    if template_type == "verify":
        subject = "ACCESS — [Prueba] Verificación de correo (6 dígitos)"
        html_test = mailer.generate_registration_verification_code_html(
            user_name="Laura Méndez (Muestra)",
            user_email=test_to,
            code="482913",
            expires_minutes=10
        )
        text_test = f"Prueba de plantilla: Verificación de correo ({now_str}). Código muestra: 482913"
    elif template_type == "reset":
        subject = "ACCESS — [Prueba] Recuperación de contraseña (6 dígitos)"
        html_test = mailer.generate_password_reset_code_html(
            user_name="Laura Méndez (Muestra)",
            user_email=test_to,
            code="048213",
            expires_minutes=10
        )
        text_test = f"Prueba de plantilla: Recuperación de contraseña ({now_str}). Código muestra: 048213"
    elif template_type == "pending_admin":
        subject = "ACCESS — [Prueba] Nueva solicitud de registro"
        html_test = mailer.generate_registration_pending_admin_html(
            applicant_name="Laura Méndez (Muestra)",
            applicant_email="laura.mendez@empresa.com",
            company_name="Industrias Quodo S.A.",
            requested_at=now_str,
            admin_panel_url=f"{base_url}/dashboard" if base_url else ""
        )
        text_test = f"Prueba de plantilla: Nueva solicitud pendiente ({now_str})."
    elif template_type == "approved":
        subject = "ACCESS — [Prueba] Cuenta aprobada"
        vence = (datetime.date.today() + datetime.timedelta(days=30)).strftime("%Y-%m-%d")
        html_test = mailer.generate_account_approved_html(
            user_name="Laura Méndez (Muestra)",
            user_email=test_to,
            plan="MENSUAL",
            fecha_vencimiento=vence,
            login_url=f"{base_url}/login" if base_url else ""
        )
        text_test = f"Prueba de plantilla: Cuenta aprobada ({now_str})."
    elif template_type == "report":
        subject = "ACCESS — [Prueba] Reporte de Asistencia"
        html_test = mailer.generate_report_html(
            report_title="Bitácora de Asistencia (Muestra)",
            filters_desc="Últimos 7 días • Sucursal Matriz",
            summary_kpis=[
                {"label": "Checadas", "value": "148"},
                {"label": "Presentes", "value": "24"},
                {"label": "Retardos", "value": "2"},
                {"label": "Relojes", "value": "2/2"}
            ],
            headers=["Colaborador", "Área", "Hora", "Estatus"],
            rows=[
                ["Laura Méndez", "Operaciones", "08:01", "ASISTENCIA PUNTUAL"],
                ["Carlos Ruiz", "Logística", "08:19", "RETARDO (19m)"]
            ],
            notes="Correo de prueba generado desde la Consola Admin."
        )
        text_test = f"Prueba de plantilla: Reporte de Asistencia ({now_str})."
    elif template_type == "dashboard_summary":
        subject = "ACCESS — [Prueba] Resumen de Inicio"
        html_test = mailer.generate_dashboard_summary_email_html(
            company_name="Empresa Muestra S.A.",
            branch_scope_label="Todas las sucursales",
            period_label="7 días",
            date_range_label="20/11/2026 - 27/11/2026",
            kpis={
                "valid_checkins": 148,
                "total_checkins": 152,
                "present_employees": 24,
                "total_employees": 26,
                "coverage_pct": 92,
                "total_retardos": 2,
                "total_incompletos": 1,
                "total_faltas": 1,
                "total_horas": 192,
                "relojes_online": 2,
                "relojes_total": 2
            },
            by_branch=[
                {"nombre": "Matriz", "valid_checkins": 96, "employees_count": 16, "devices_online": 1, "devices_total": 1},
                {"nombre": "Norte", "valid_checkins": 52, "employees_count": 10, "devices_online": 1, "devices_total": 1}
            ],
            daily_series=[
                {"day": "Lun 23", "count": 48},
                {"day": "Mar 24", "count": 51},
                {"day": "Mié 25", "count": 49}
            ],
            employee_rows=[
                {"nombre": "Laura Méndez", "codigo_empleado": "001", "area_nombre": "Operaciones", "dias_asistidos": 3, "horas_trabajadas": 24, "retardos": 0, "estatus": "PUNTUAL"},
                {"nombre": "Carlos Ruiz", "codigo_empleado": "002", "area_nombre": "Logística", "dias_asistidos": 3, "horas_trabajadas": 23.5, "retardos": 1, "estatus": "RETARDO"}
            ],
            notes="Resumen automático de muestra.",
            has_csv_attachment=False
        )
        text_test = f"Prueba de plantilla: Resumen de Inicio ({now_str})."
    else:
        subject = "ACCESS — Prueba de Correo del Sistema"
        html_test = mailer.generate_test_email_html(
            smtp_host=(cfg_override.get("smtp_host") or "").strip(),
            sender_email=sender_email,
            recipient_email=test_to,
            now_str=now_str
        )
        text_test = f"Prueba exitosa de correo del sistema ACCESS ({now_str})."

    res = await asyncio.to_thread(
        mailer.send_email_message,
        to_email=test_to,
        subject=subject,
        html_content=html_test,
        text_content=text_test,
        config_override=cfg_override
    )
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "Error al conectar con el servidor SMTP."))
    return {"status": "success", "message": res.get("message")}


@router.put("/api/admin/users/{target_user_id}/subscription")
async def api_admin_update_subscription(
    target_user_id: int,
    payload: Dict[str, Any] = Body(...),
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    res = db.admin_update_user_subscription(target_user_id, payload)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo actualizar la suscripción."))
    return {"status": "success", "message": "Suscripción y permisos actualizados correctamente."}


@router.delete("/api/admin/users/{target_user_id}")
async def api_admin_delete_user(
    target_user_id: int,
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    res = db.admin_delete_rh_user(target_user_id)
    if not res.get("ok"):
        raise HTTPException(status_code=404, detail=res.get("error", "Usuario RH no encontrado."))
    return {"status": "success", "message": "Cuenta de usuario RH eliminada correctamente."}


