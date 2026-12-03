"""Autenticación, registro con verificación, recuperación de contraseña y perfil."""

import asyncio
import datetime
from typing import Any, Dict

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse

import config
import core.database as db
import core.mailer as mailer
from routers.common import enforce_rate_limit, get_server_base_url, require_auth

router = APIRouter(tags=["Auth"])

@router.post("/api/auth/login")
async def auth_login(request: Request, response: Response, payload: Dict[str, Any] = Body(...)):
    identifier = str(payload.get("email") or payload.get("username") or "").strip()
    password = str(payload.get("password") or "")
    enforce_rate_limit(request, "login_ip", 30, 300)
    if identifier:
        enforce_rate_limit(request, "login_id", 10, 300, extra_key=identifier)

    auth_res = db.authenticate_user_detailed(identifier, password)
    if not auth_res.get("ok"):
        reason = auth_res.get("reason")
        if reason in ("email_unverified", "pending_approval", "rejected", "inactive"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=auth_res.get("detail") or "Tu cuenta no se encuentra habilitada para iniciar sesión."
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciales incorrectas o cuenta desactivada. Verifique su usuario o contraseña."
        )

    user = auth_res["user"]
    token = db.create_user_session(user["id"], user["username"], duration_hours=24)
    is_https = (request.url.scheme == "https") or (request.headers.get("x-forwarded-proto") == "https")
    response.set_cookie(
        key="access_session",
        value=token,
        httponly=True,
        secure=is_https,
        max_age=86400,
        samesite="lax"
    )
    return {"status": "success", "user": user, "token": token}


@router.post("/api/auth/register")
async def auth_register(request: Request, payload: Dict[str, Any] = Body(...)):
    enforce_rate_limit(request, "register", 5, 900)
    nombre = str(payload.get("nombre") or payload.get("name") or "").strip()
    email = str(payload.get("email") or "").strip()
    password = str(payload.get("password") or "")
    empresa_solicitada = str(payload.get("empresa") or payload.get("empresa_solicitada") or "").strip()
    rol = str(payload.get("rol") or "Recursos Humanos").strip()

    sys_cfg = db.get_system_email_config(mask_password=False)
    if not sys_cfg.get("is_configured"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El servicio de correo del sistema aún no está configurado para verificar cuentas nuevas. Contacta al administrador."
        )

    res = db.register_pending_user(
        nombre=nombre,
        email=email,
        password=password,
        empresa_solicitada=empresa_solicitada,
        rol=rol
    )
    if not res.get("ok"):
        code = res.get("code")
        status_code = status.HTTP_409_CONFLICT if code in ("duplicate", "already_pending") else status.HTTP_400_BAD_REQUEST
        raise HTTPException(status_code=status_code, detail=res.get("error", "No se pudo completar el registro."))

    new_u = res["user"]
    code_res = db.create_registration_verification_code(new_u["email"], expires_minutes=10, cooldown_seconds=0)
    if not code_res.get("ok"):
        raise HTTPException(
            status_code=code_res.get("status_code", status.HTTP_400_BAD_REQUEST),
            detail=code_res.get("error", "No se pudo generar el código de verificación.")
        )

    html_body = mailer.generate_registration_verification_code_html(
        user_name=code_res["nombre"],
        user_email=code_res["email"],
        code=code_res["code"],
        expires_minutes=code_res["expires_minutes"]
    )
    text_body = (
        f"Hola {code_res['nombre']},\n\n"
        f"Tu código de verificación de 6 dígitos para confirmar tu registro en ACCESS es: {code_res['code']}\n"
        f"Este código expira en {code_res['expires_minutes']} minutos."
    )
    mail_res = await asyncio.to_thread(
        mailer.send_email_message,
        to_email=code_res["email"],
        subject="ACCESS — Código de verificación para confirmar tu registro",
        html_content=html_body,
        text_content=text_body,
        config_override=sys_cfg
    )
    if not mail_res.get("ok"):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="No se pudo enviar el código de verificación a tu correo. Verifica la configuración SMTP o intenta más tarde."
        )

    return {
        "status": "success",
        "requires_verification": True,
        "email": code_res["email"],
        "masked_email": code_res["masked_email"],
        "expires_in_minutes": code_res["expires_minutes"],
        "message": "Te enviamos un código de 6 dígitos a tu correo para confirmar tu registro."
    }


@router.post("/api/auth/register/resend")
async def auth_register_resend(request: Request, payload: Dict[str, Any] = Body(...)):
    email = str(payload.get("email") or "").strip().lower()
    enforce_rate_limit(request, "register_resend", 5, 600, extra_key=email)
    sys_cfg = db.get_system_email_config(mask_password=False)
    if not sys_cfg.get("is_configured"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El servicio de correo del sistema aún no está configurado."
        )

    code_res = db.create_registration_verification_code(email, expires_minutes=10, cooldown_seconds=45)
    if not code_res.get("ok"):
        raise HTTPException(
            status_code=code_res.get("status_code", status.HTTP_400_BAD_REQUEST),
            detail=code_res.get("error", "No se pudo reenviar el código.")
        )

    html_body = mailer.generate_registration_verification_code_html(
        user_name=code_res["nombre"],
        user_email=code_res["email"],
        code=code_res["code"],
        expires_minutes=code_res["expires_minutes"]
    )
    text_body = (
        f"Hola {code_res['nombre']},\n\n"
        f"Tu nuevo código de verificación de 6 dígitos para confirmar tu registro en ACCESS es: {code_res['code']}\n"
        f"Este código expira en {code_res['expires_minutes']} minutos."
    )
    mail_res = await asyncio.to_thread(
        mailer.send_email_message,
        to_email=code_res["email"],
        subject="ACCESS — Nuevo código de verificación de registro",
        html_content=html_body,
        text_content=text_body,
        config_override=sys_cfg
    )
    if not mail_res.get("ok"):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="No se pudo reenviar el código de verificación."
        )

    return {
        "status": "success",
        "masked_email": code_res["masked_email"],
        "message": "Nuevo código de verificación enviado a tu correo."
    }


@router.post("/api/auth/register/verify")
async def auth_register_verify(request: Request, payload: Dict[str, Any] = Body(...)):
    email = str(payload.get("email") or "").strip().lower()
    code = str(payload.get("code") or "").strip()
    enforce_rate_limit(request, "register_verify", 10, 600, extra_key=email)

    res = db.verify_registration_email_code(email, code)
    if not res.get("ok"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res.get("error", "Código inválido."))

    new_u = res["user"]
    admin_notified = False
    if not res.get("already_verified"):
        admin_email = db.get_admin_notification_email()
        sys_cfg = db.get_system_email_config(mask_password=False)
        base_url = config.PUBLIC_BASE_URL or str(request.base_url).rstrip("/")
        admin_panel_url = f"{base_url}/dashboard" if base_url else ""

        if sys_cfg.get("is_configured") and admin_email and "@" in admin_email:
            try:
                html_body = mailer.generate_registration_pending_admin_html(
                    applicant_name=new_u["nombre"],
                    applicant_email=new_u["email"],
                    company_name=new_u.get("empresa_solicitada") or "Sin especificar",
                    requested_at=new_u.get("created_at") or db.now_mexico().strftime("%Y-%m-%d %H:%M:%S"),
                    admin_panel_url=admin_panel_url
                )
                text_body = (
                    f"Nueva solicitud de registro verificada en ACCESS.\n"
                    f"Nombre: {new_u['nombre']}\n"
                    f"Correo: {new_u['email']}\n"
                    f"Empresa: {new_u.get('empresa_solicitada') or 'Sin especificar'}\n"
                    f"Ingresa a {admin_panel_url} para aprobar o rechazar el acceso."
                )
                mail_res = await asyncio.to_thread(
                    mailer.send_email_message,
                    to_email=admin_email,
                    subject=f"ACCESS — Nueva solicitud de registro: {new_u['nombre']}",
                    html_content=html_body,
                    text_content=text_body,
                    config_override=sys_cfg
                )
                admin_notified = bool(mail_res.get("ok"))
            except Exception:
                admin_notified = False

    return {
        "status": "success",
        "email": new_u["email"],
        "admin_notified": admin_notified,
        "message": "Correo verificado correctamente. Tu solicitud quedó pendiente de aprobación por el administrador."
    }


@router.post("/api/auth/forgot-password/request")
async def auth_forgot_password_request(request: Request, payload: Dict[str, Any] = Body(...)):
    identifier = str(payload.get("identifier") or payload.get("email") or payload.get("username") or "").strip()
    enforce_rate_limit(request, "forgot_request", 5, 900, extra_key=identifier)
    sys_cfg = db.get_system_email_config(mask_password=False)
    if not sys_cfg.get("is_configured"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El servicio de correo del sistema aún no está configurado. Contacta al administrador."
        )

    res = db.create_password_reset_code(identifier, expires_minutes=10, cooldown_seconds=60)
    if not res.get("ok"):
        raise HTTPException(
            status_code=res.get("status_code", status.HTTP_400_BAD_REQUEST),
            detail=res.get("error", "No se pudo generar el código de verificación.")
        )

    html_body = mailer.generate_password_reset_code_html(
        user_name=res["nombre"],
        user_email=res["email"],
        code=res["code"],
        expires_minutes=res["expires_minutes"]
    )
    text_body = (
        f"Hola {res['nombre']},\n\n"
        f"Tu código de verificación de 6 dígitos para restablecer tu contraseña en ACCESS es: {res['code']}\n"
        f"Este código expira en {res['expires_minutes']} minutos."
    )
    mail_res = await asyncio.to_thread(
        mailer.send_email_message,
        to_email=res["email"],
        subject="ACCESS — Código de verificación para restablecer contraseña",
        html_content=html_body,
        text_content=text_body,
        config_override=sys_cfg
    )
    if not mail_res.get("ok"):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="No se pudo enviar el correo de verificación. Verifica la configuración SMTP o intenta más tarde."
        )

    return {
        "status": "success",
        "masked_email": res["masked_email"],
        "expires_in_minutes": res["expires_minutes"],
        "message": "Código de verificación enviado a tu correo."
    }


@router.post("/api/auth/forgot-password/verify")
async def auth_forgot_password_verify(request: Request, payload: Dict[str, Any] = Body(...)):
    identifier = str(payload.get("identifier") or payload.get("email") or payload.get("username") or "").strip()
    code = str(payload.get("code") or "").strip()
    enforce_rate_limit(request, "forgot_verify", 10, 600, extra_key=identifier)
    res = db.verify_password_reset_code(identifier, code, consume=False)
    if not res.get("ok"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res.get("error", "Código inválido."))
    return {"status": "success", "valid": True}


@router.post("/api/auth/forgot-password/reset")
async def auth_forgot_password_reset(request: Request, payload: Dict[str, Any] = Body(...)):
    identifier = str(payload.get("identifier") or payload.get("email") or payload.get("username") or "").strip()
    code = str(payload.get("code") or "").strip()
    new_password = str(payload.get("new_password") or payload.get("password") or "")
    enforce_rate_limit(request, "forgot_reset", 10, 600, extra_key=identifier)
    res = db.reset_password_with_code(identifier, code, new_password)
    if not res.get("ok"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res.get("error", "No se pudo actualizar la contraseña."))
    return {
        "status": "success",
        "email": res["email"],
        "message": "Contraseña actualizada correctamente. Ya puedes iniciar sesión."
    }


@router.post("/api/auth/logout")
@router.get("/logout")
async def auth_logout(request: Request, response: Response):
    token = request.cookies.get("access_session")
    if token:
        db.delete_user_session(token)
    res = RedirectResponse(url="/login", status_code=302)
    res.delete_cookie(key="access_session")
    return res


@router.get("/api/auth/me")
async def auth_me(user: Dict[str, Any] = Depends(require_auth)):
    companies = []
    if user.get("role_type") == "CLIENTE_RH":
        companies = db.get_user_companies(user["id"])
    return {"status": "success", "user": user, "companies": companies}


@router.put("/api/auth/me")
async def auth_update_me(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_auth)
):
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

    if new_password:
        confirm_password = payload.get("confirm_password")
        if len(new_password) < 6:
            raise HTTPException(status_code=400, detail="La nueva contraseña debe tener al menos 6 caracteres.")
        if confirm_password is not None and str(confirm_password).strip() != new_password:
            raise HTTPException(status_code=400, detail="La nueva contraseña y su confirmación no coinciden.")

    res = db.update_user_own_account(user["id"], payload)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo actualizar la cuenta."))
    return {
        "status": "success",
        "user": res["user"],
        "message": "Datos de la cuenta actualizados correctamente."
    }


