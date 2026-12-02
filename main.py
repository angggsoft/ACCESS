"""
ACCESS — Plataforma Cloud SaaS de Control de Asistencia Biométrica y Pre-Nómina
Arquitectura Multi-Empresa, Multi-Sucursal, Protocolo One-Way Push Hikvision (Reloj ➔ Servidor)
y Segregación Estricta de Roles (CLIENTE_RH vs ADMIN_SAAS).
"""

import os
import json
import socket
import secrets
import asyncio
import datetime
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo
from pathlib import Path
from typing import Dict, Any, Optional, List
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response, Depends, HTTPException, Body, status
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

import config
import core.database as db
import core.mailer as mailer
import io
import csv
import re

BASE_DIR = Path(__file__).parent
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


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Modo One-Way Push (Reloj ➔ Servidor): El servidor NO realiza conexiones salientes hacia el reloj.
    yield


app = FastAPI(
    title="ACCESS Cloud — Control de Asistencia y Pre-Nómina Multi-Tenant",
    description="Plataforma SaaS de Gestión Remota de Relojes Hikvision (One-Way Push)",
    version="3.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def no_cache_Dynamic(request: Request, call_next):
    path = request.url.path
    response = await call_next(request)
    if path.startswith("/iclock"):
        response.headers["Cache-Control"] = "no-cache"
        return response
    if path.startswith("/assets/js/") or path in ["/dashboard", "/login", "/"]:
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate, max-age=0"
    return response


if ASSETS_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")
if CAPTURES_DIR.exists():
    app.mount("/captures", StaticFiles(directory=str(CAPTURES_DIR)), name="captures")


# ==========================================
# HTML ROUTES
# ==========================================

@app.get("/favicon.ico", include_in_schema=False)
async def favicon_ico():
    fav_path = ASSETS_DIR / "access_dark.ico"
    if fav_path.exists():
        return FileResponse(fav_path, media_type="image/x-icon")
    return Response(status_code=404)


@app.get("/", response_class=RedirectResponse)
async def root_redirect():
    return RedirectResponse(url="/login")


@app.get("/login", response_class=HTMLResponse)
async def login_page(request: Request):
    token = request.cookies.get("access_session")
    if token and db.get_user_from_session(token):
        return RedirectResponse(url="/dashboard", status_code=302)
    login_file = TEMPLATES_DIR / "login.html"
    return HTMLResponse(content=login_file.read_text(encoding="utf-8"))


@app.get("/dashboard", response_class=HTMLResponse)
async def dashboard_page(request: Request):
    token = request.cookies.get("access_session")
    user = db.get_user_from_session(token) if token else None
    if not user:
        return RedirectResponse(url="/login", status_code=302)
    dash_file = TEMPLATES_DIR / "dashboard.html"
    return HTMLResponse(content=dash_file.read_text(encoding="utf-8"))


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
# AUTH API
# ==========================================

@app.post("/api/auth/login")
async def auth_login(request: Request, response: Response, payload: Dict[str, Any] = Body(...)):
    identifier = str(payload.get("email") or payload.get("username") or "").strip()
    password = str(payload.get("password") or "")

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


@app.post("/api/auth/register")
async def auth_register(request: Request, payload: Dict[str, Any] = Body(...)):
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


@app.post("/api/auth/register/resend")
async def auth_register_resend(payload: Dict[str, Any] = Body(...)):
    email = str(payload.get("email") or "").strip().lower()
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


@app.post("/api/auth/register/verify")
async def auth_register_verify(request: Request, payload: Dict[str, Any] = Body(...)):
    email = str(payload.get("email") or "").strip().lower()
    code = str(payload.get("code") or "").strip()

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
                    requested_at=new_u.get("created_at") or datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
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


@app.post("/api/auth/forgot-password/request")
async def auth_forgot_password_request(payload: Dict[str, Any] = Body(...)):
    identifier = str(payload.get("identifier") or payload.get("email") or payload.get("username") or "").strip()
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


@app.post("/api/auth/forgot-password/verify")
async def auth_forgot_password_verify(payload: Dict[str, Any] = Body(...)):
    identifier = str(payload.get("identifier") or payload.get("email") or payload.get("username") or "").strip()
    code = str(payload.get("code") or "").strip()
    res = db.verify_password_reset_code(identifier, code, consume=False)
    if not res.get("ok"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res.get("error", "Código inválido."))
    return {"status": "success", "valid": True}


@app.post("/api/auth/forgot-password/reset")
async def auth_forgot_password_reset(payload: Dict[str, Any] = Body(...)):
    identifier = str(payload.get("identifier") or payload.get("email") or payload.get("username") or "").strip()
    code = str(payload.get("code") or "").strip()
    new_password = str(payload.get("new_password") or payload.get("password") or "")
    res = db.reset_password_with_code(identifier, code, new_password)
    if not res.get("ok"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res.get("error", "No se pudo actualizar la contraseña."))
    return {
        "status": "success",
        "email": res["email"],
        "message": "Contraseña actualizada correctamente. Ya puedes iniciar sesión."
    }


@app.post("/api/auth/logout")
@app.get("/logout")
async def auth_logout(request: Request, response: Response):
    token = request.cookies.get("access_session")
    if token:
        db.delete_user_session(token)
    res = RedirectResponse(url="/login", status_code=302)
    res.delete_cookie(key="access_session")
    return res


@app.get("/api/auth/me")
async def auth_me(user: Dict[str, Any] = Depends(require_auth)):
    companies = []
    if user.get("role_type") == "CLIENTE_RH":
        companies = db.get_user_companies(user["id"])
    return {"status": "success", "user": user, "companies": companies}


@app.put("/api/auth/me")
async def auth_update_me(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_auth)
):
    new_password = str(payload.get("new_password") or "").strip()
    if new_password:
        current_password = str(payload.get("current_password") or "")
        confirm_password = payload.get("confirm_password")
        if not current_password:
            raise HTTPException(status_code=400, detail="Ingresa tu contraseña actual para confirmar el cambio de contraseña.")
        if not db.verify_user_password(user["id"], current_password):
            raise HTTPException(status_code=400, detail="La contraseña actual es incorrecta.")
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


# ==========================================
# CONSOLA EXCLUSIVA ADMINISTRADOR SAAS (GESTIÓN DE USUARIOS Y SUSCRIPCIONES)
# ==========================================

@app.get("/api/admin/users")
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


@app.post("/api/admin/users")
async def api_admin_create_user(
    payload: Dict[str, Any] = Body(...),
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    res = db.admin_create_rh_user(payload)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "Error al crear usuario RH."))
    return {"status": "success", "user_id": res["user_id"], "message": "Cuenta de usuario RH y suscripción creadas correctamente."}


@app.post("/api/admin/users/{target_user_id}/approve")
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


@app.post("/api/admin/users/{target_user_id}/reject")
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


@app.get("/api/public/email-cid/{cid}.png")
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


@app.get("/api/admin/email/config")
async def api_admin_get_email_config(admin_user: Dict[str, Any] = Depends(require_saas_admin)):
    return {
        "status": "success",
        "config": db.get_system_email_config(mask_password=True),
        "admin_notification_email": db.get_admin_notification_email()
    }


@app.post("/api/admin/email/config")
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


@app.post("/api/admin/email/test")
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


@app.put("/api/admin/users/{target_user_id}/subscription")
async def api_admin_update_subscription(
    target_user_id: int,
    payload: Dict[str, Any] = Body(...),
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    res = db.admin_update_user_subscription(target_user_id, payload)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo actualizar la suscripción."))
    return {"status": "success", "message": "Suscripción y permisos actualizados correctamente."}


@app.delete("/api/admin/users/{target_user_id}")
async def api_admin_delete_user(
    target_user_id: int,
    admin_user: Dict[str, Any] = Depends(require_saas_admin)
):
    res = db.admin_delete_rh_user(target_user_id)
    if not res.get("ok"):
        raise HTTPException(status_code=404, detail=res.get("error", "Usuario RH no encontrado."))
    return {"status": "success", "message": "Cuenta de usuario RH eliminada correctamente."}


# ==========================================
# GESTIÓN MULTI-EMPRESA, MULTI-SUCURSAL Y CLAVE DINÁMICA 5 MIN (TOTP)
# ==========================================

@app.get("/api/companies")
async def api_list_companies(user: Dict[str, Any] = Depends(require_rh_active)):
    companies = db.get_user_companies(user["id"])
    return {"status": "success", "companies": companies}


@app.post("/api/companies")
async def api_create_company(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    nombre = (payload.get("nombre") or "").strip()
    rfc = (payload.get("rfc") or "").strip()
    industria = (payload.get("industria") or "General").strip()
    sucursal_inicial = (payload.get("sucursal_inicial") or "Sucursal Matriz").strip()

    if not nombre:
        raise HTTPException(status_code=400, detail="El nombre o razón social de la empresa es obligatorio.")

    # Validar límite de empresas según su suscripción
    current_companies = db.get_user_companies(user["id"])
    max_emp = (user.get("subscription") or {}).get("max_empresas", 5)
    if len(current_companies) >= max_emp:
        raise HTTPException(
            status_code=400,
            detail=f"Has alcanzado el límite de {max_emp} empresas permitidas en tu suscripción actual."
        )

    created = db.create_company_for_user(
        user_id=user["id"],
        nombre=nombre,
        rfc=rfc,
        industria=industria,
        first_branch_name=sucursal_inicial
    )
    return {
        "status": "success",
        "company": created,
        "companies": db.get_user_companies(user["id"]),
        "message": f"Empresa '{nombre}' y sucursal '{sucursal_inicial}' creadas exitosamente."
    }


@app.get("/api/companies/{empresa_id}/invite-totp")
async def api_get_company_invite_totp(
    empresa_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Obtiene el Código de Invitación de la empresa y la Clave Dinámica de 6 dígitos
    que se renueva automáticamente cada 5 minutos (300 segundos).
    Solo accesible para el creador/administrador (OWNER) de esa empresa.
    """
    info = db.get_company_invitation_totp(user["id"], empresa_id)
    if not info:
        raise HTTPException(status_code=404, detail="Empresa no encontrada o sin acceso.")
    if info.get("error") == "not_owner":
        raise HTTPException(
            status_code=403,
            detail="Solo el creador/administrador de esta empresa puede generar y ver la Clave Dinámica de invitación."
        )
    return {"status": "success", "invitation": info}


@app.post("/api/companies/join")
async def api_join_company(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Permite a un usuario de RH agregarse a una empresa existente proporcionando:
    1. El Código de Invitación de la empresa (ej. EMP-QUODO-01)
    2. La Clave Dinámica vigente de 6 dígitos (que rota cada 5 minutos)
    """
    codigo = (payload.get("codigo_invitacion") or "").strip()
    clave = (payload.get("clave_dinamica") or "").strip()

    if not codigo or not clave:
        raise HTTPException(status_code=400, detail="Debes ingresar tanto el Código de Invitación como la Clave Dinámica de 5 minutos.")

    res = db.join_company_by_invite(user["id"], codigo, clave)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error"))

    return {
        "status": "success",
        "empresa_id": res["empresa_id"],
        "nombre": res["nombre"],
        "already_member": res.get("already_member", False),
        "companies": db.get_user_companies(user["id"]),
        "message": f"Te has vinculado exitosamente a la empresa '{res['nombre']}'."
    }


@app.delete("/api/companies/{empresa_id}/members/{member_user_id}")
async def api_remove_company_member(
    empresa_id: int,
    member_user_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """Revoca el acceso de un miembro RH de la empresa (solo creador/OWNER)."""
    res = db.remove_company_member(user["id"], empresa_id, member_user_id)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error"))
    return {
        "status": "success",
        "companies": db.get_user_companies(user["id"]),
        "message": "Acceso del miembro revocado correctamente."
    }


@app.get("/api/companies/{empresa_id}/org-chart")
async def api_get_company_org_chart(
    empresa_id: int,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    if not db.user_has_company_access(user["id"], empresa_id):
        raise HTTPException(status_code=403, detail="No tienes acceso a esta empresa.")
    scoped_branch = sucursal_id if (sucursal_id is not None and sucursal_id > 0) else None
    org_chart = db.get_company_org_chart(empresa_id, sucursal_id=scoped_branch)
    if not org_chart:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    return {"status": "success", "org_chart": org_chart}


@app.post("/api/branches")
async def api_create_branch(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    empresa_id = int(payload.get("empresa_id") or 0)
    nombre = (payload.get("nombre") or "").strip()
    ubicacion = (payload.get("ubicacion") or "").strip()
    codigo = (payload.get("codigo") or "").strip()
    debounce = int(payload.get("debounce_seconds") or 180)
    tolerancia = int(payload.get("tolerancia_minutos") or 10)

    if not empresa_id or not nombre:
        raise HTTPException(status_code=400, detail="Empresa y nombre de la sucursal son obligatorios.")

    if not db.user_has_company_access(user["id"], empresa_id):
        raise HTTPException(status_code=403, detail="No tienes acceso a la empresa seleccionada.")

    branch = db.create_branch_for_company(
        empresa_id=empresa_id,
        nombre=nombre,
        ubicacion=ubicacion,
        codigo=codigo,
        debounce_seconds=debounce,
        tolerancia_minutos=tolerancia
    )
    return {
        "status": "success",
        "branch": branch,
        "companies": db.get_user_companies(user["id"]),
        "message": f"Sucursal '{nombre}' agregada correctamente."
    }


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


@app.post("/api/v1/webhooks/hikvision/{webhook_token}")
@app.post("/api/v1/webhooks/hikvision")
@app.post("/ISAPI/Event/notification/alertStream")
async def receive_hikvision_webhook(request: Request, webhook_token: Optional[str] = None):
    """
    Receptor Unidireccional (One-Way Push: Reloj ➔ Servidor).
    El reloj Hikvision sube automáticamente sus eventos y latidos a este endpoint.
    Identifica la Empresa y Sucursal mediante `webhook_token` (o número de serie/nombre).
    """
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
        photo_filename = f"capture_{datetime.datetime.now().strftime('%Y%m%d_%H%M%S')}_{os.urandom(2).hex()}.jpg"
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
    dt_str = event_data.get("dateTime") or event_data.get("time") or datetime.datetime.now().strftime("%Y-%m-%dT%H:%M:%S-06:00")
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

@app.get("/iclock/cdata", response_class=PlainTextResponse)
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


@app.post("/iclock/cdata", response_class=PlainTextResponse)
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


@app.get("/iclock/getrequest", response_class=PlainTextResponse)
async def zkteco_adms_getrequest(request: Request):
    """Polling periódico del reloj ZKTeco para mantener estado ONLINE."""
    sn = (request.query_params.get("SN") or "").strip()
    if sn:
        clock = db.get_clock_by_serial(sn)
        if clock:
            db.touch_clock_heartbeat(clock["id"])
    return PlainTextResponse("OK")


@app.post("/iclock/devicecmd", response_class=PlainTextResponse)
async def zkteco_adms_devicecmd(request: Request):
    """Confirmación de comandos de terminal ZKTeco."""
    sn = (request.query_params.get("SN") or "").strip()
    if sn:
        clock = db.get_clock_by_serial(sn)
        if clock:
            db.touch_clock_heartbeat(clock["id"])
    return PlainTextResponse("OK")


@app.post("/api/devices/{device_id}/simulate-push")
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

    now_iso = datetime.datetime.now().strftime("%Y-%m-%dT%H:%M:%S-06:00")
    res = db.record_checkin(
        serial_no=int(datetime.datetime.now().timestamp()) % 100000,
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


@app.get("/api/dashboard/overview")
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


@app.get("/api/v1/attendance/records")
@app.get("/api/attendance/records")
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


@app.post("/api/attendance/manual")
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


# --- RELOJES CHECADORES (ONE-WAY PUSH) ---

@app.get("/api/devices")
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


@app.get("/api/devices/{device_id}/routing")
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


@app.put("/api/devices/{device_id}/routing")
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


@app.post("/api/devices")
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


@app.post("/api/devices/{device_id}/security-code")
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


@app.post("/api/devices/{device_id}/reset-records")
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


@app.delete("/api/devices/{device_id}")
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


# --- EMPLEADOS (CATÁLOGO EN LA NUBE + AUTO-DESCUBRIMIENTO PUSH) ---

@app.get("/api/employees")
async def api_get_employees(
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    all_branches: bool = False,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    allow_all = bool(all_branches or (sucursal_id == 0))
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=allow_all
    )
    conn = db.get_conn()
    branch_rows = conn.execute("SELECT id, nombre FROM sucursales WHERE empresa_id = ?", (emp_id,)).fetchall()
    branches_map = {int(b["id"]): b["nombre"] for b in branch_rows}
    conds = ["empresa_id = ?"]
    params: list = [emp_id]
    if suc_id:
        conds.append("sucursal_id = ?")
        params.append(suc_id)
    default_tol = int(db.get_setting("tolerancia_minutos", 10, user_id=user["id"]) or 10)
    resolver = db.build_schedule_resolver(conn, emp_id, suc_id, default_tol=default_tol)
    rows = sorted(
        [
            _enrich_empleado(r, resolver, branches_map)
            for r in conn.execute(f"SELECT * FROM empleados WHERE {' AND '.join(conds)}", tuple(params)).fetchall()
        ],
        key=lambda e: db._natural_code_sort_key(e.get("codigo_empleado"))
    )
    conn.close()
    return {"status": "success", "employees": rows}


@app.post("/api/employees")
async def api_create_or_update_employee(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Registra o actualiza los datos de RH (Nombre, Sucursal Base, Área, Puesto, Turno y Horario)
    de un colaborador único dentro de la empresa. El enrolamiento biométrico se realiza en los relojes físicos.
    """
    req_emp_id = payload.get("empresa_id")
    req_suc_id = payload.get("sucursal_id")
    has_explicit_suc = req_suc_id not in (None, "", "null", 0, "0")
    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, int(req_suc_id) if has_explicit_suc else None)

    emp_no = str(payload.get("codigo_empleado", "")).strip()
    if not emp_no:
        raise HTTPException(status_code=400, detail="El ID de reloj del colaborador es obligatorio.")

    codigo_contpaqi = str(payload.get("codigo_contpaqi") or "").strip()
    nombre = (payload.get("nombre") or "").strip() or f"Empleado #{emp_no}"
    area_nombre = (payload.get("area") or payload.get("area_nombre") or "General").strip()
    puesto = (payload.get("puesto") or "Colaborador").strip()
    pin = str(payload.get("pin") or "").strip()
    tiene_huella = 1 if payload.get("tiene_huella") else 0
    tiene_rostro = 1 if payload.get("tiene_rostro") else 0
    horario_mode = str(payload.get("horario_mode") or "").strip().lower()

    conn = db.get_conn()
    try:
        cur = conn.cursor()
        existing = cur.execute(
            "SELECT id, sucursal_id, horario_id, turno, reloj_asignado FROM empleados WHERE empresa_id = ? AND codigo_empleado = ?",
            (emp_id, emp_no)
        ).fetchone()

        if existing:
            target_suc_id = int(suc_id) if has_explicit_suc else int(existing["sucursal_id"] or suc_id or 1)
            reloj_asignado = (payload.get("reloj_asignado") or existing["reloj_asignado"] or "Sucursal Activa").strip()
        else:
            target_suc_id = int(suc_id or 1)
            reloj_asignado = (payload.get("reloj_asignado") or "Sucursal Activa").strip()

        old_horario_id = existing["horario_id"] if existing and "horario_id" in existing.keys() else None
        new_horario_id = old_horario_id
        turno_override = None

        if horario_mode == "area":
            new_horario_id = None
            area_row = cur.execute(
                "SELECT turno, horario, horario_id FROM areas WHERE empresa_id = ? AND sucursal_id = ? AND LOWER(TRIM(nombre)) = LOWER(TRIM(?)) LIMIT 1",
                (emp_id, target_suc_id, area_nombre)
            ).fetchone()
            if not area_row:
                area_row = cur.execute(
                    "SELECT turno, horario, horario_id FROM areas WHERE empresa_id = ? AND LOWER(TRIM(nombre)) = LOWER(TRIM(?)) LIMIT 1",
                    (emp_id, area_nombre)
                ).fetchone()
            if area_row:
                area_hid = area_row["horario_id"] if "horario_id" in area_row.keys() else None
                area_sched = db.get_schedule_by_id(int(area_hid), emp_id, conn=conn) if area_hid else None
                turno_override = (area_sched["nombre"] if area_sched else db.clean_turno_label(area_row["turno"])) or "Matutino"
        elif horario_mode == "plantilla":
            req_hid = payload.get("horario_id")
            if req_hid in (None, "", "null"):
                raise HTTPException(status_code=400, detail="Selecciona una plantilla de horario válida.")
            try:
                req_hid_int = int(req_hid)
            except (ValueError, TypeError):
                raise HTTPException(status_code=400, detail="ID de plantilla de horario inválido.")
            tpl = db.get_schedule_by_id(req_hid_int, emp_id, conn=conn)
            if not tpl:
                raise HTTPException(status_code=400, detail="La plantilla de horario seleccionada no existe en esta empresa.")
            new_horario_id = int(tpl["id"])
            turno_override = tpl["nombre"]
        elif horario_mode == "personalizado":
            raw_blocks = payload.get("horario_bloques") or []
            tol_in = payload.get("horario_tolerancia_min", 10)
            target_custom_id = None
            if old_horario_id:
                old_h = cur.execute(
                    "SELECT id, es_plantilla FROM horarios WHERE id = ? AND empresa_id = ?",
                    (int(old_horario_id), emp_id)
                ).fetchone()
                if old_h and int(old_h["es_plantilla"] if old_h["es_plantilla"] is not None else 1) == 0:
                    other_emp_cnt = cur.execute(
                        "SELECT COUNT(*) as c FROM empleados WHERE empresa_id = ? AND horario_id = ? AND codigo_empleado != ?",
                        (emp_id, int(old_horario_id), emp_no)
                    ).fetchone()["c"]
                    other_area_cnt = cur.execute(
                        "SELECT COUNT(*) as c FROM areas WHERE empresa_id = ? AND horario_id = ?",
                        (emp_id, int(old_horario_id))
                    ).fetchone()["c"]
                    if int(other_emp_cnt) == 0 and int(other_area_cnt) == 0:
                        target_custom_id = int(old_horario_id)

            save_res = db.save_schedule(
                emp_id,
                target_suc_id or 1,
                {
                    "id": target_custom_id,
                    "nombre": f"Personalizado — {nombre}",
                    "descripcion": f"Horario individual de #{emp_no}",
                    "tolerancia_min": tol_in,
                    "es_plantilla": 0,
                    "bloques": raw_blocks,
                    "comida_activa": payload.get("comida_activa", False),
                    "comida_modo": payload.get("comida_modo", "duracion"),
                    "comida_inicio": payload.get("comida_inicio", "14:00"),
                    "comida_fin": payload.get("comida_fin", "15:00"),
                    "comida_duracion_min": payload.get("comida_duracion_min", 60),
                    "comida_tolerancia_min": payload.get("comida_tolerancia_min", 10)
                },
                conn=conn
            )
            if not save_res.get("ok"):
                conn._conn.rollback()
                raise HTTPException(status_code=400, detail=save_res.get("error", "Horario personalizado inválido."))
            new_horario_id = int(save_res["id"])
            turno_override = "Personalizado"

        turno = db.clean_turno_label(
            turno_override
            or payload.get("turno")
            or (existing["turno"] if existing else None)
            or "Matutino"
        )

        if existing:
            cur.execute("""
                UPDATE empleados
                SET sucursal_id = ?, nombre = ?, codigo_contpaqi = ?, area_nombre = ?, puesto = ?, turno = ?, horario_id = ?, pin = ?,
                    tiene_huella = COALESCE(?, tiene_huella), tiene_rostro = COALESCE(?, tiene_rostro)
                WHERE id = ?
            """, (target_suc_id, nombre, codigo_contpaqi, area_nombre, puesto, turno, new_horario_id, pin, tiene_huella, tiene_rostro, existing["id"]))
            cur.execute("""
                UPDATE areas SET responsable = ?
                WHERE empresa_id = ? AND responsable_empleado_id = ?
            """, (nombre, emp_id, existing["id"]))
        else:
            cur.execute("""
                INSERT INTO empleados (
                    empresa_id, sucursal_id, codigo_empleado, codigo_contpaqi, nombre, area_nombre, puesto, turno, horario_id, pin,
                    tiene_huella, tiene_rostro, tiene_tarjeta, admin_ui, reloj_asignado, estado
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'ACTIVO')
            """, (emp_id, target_suc_id, emp_no, codigo_contpaqi, nombre, area_nombre, puesto, turno, new_horario_id, pin, tiene_huella, tiene_rostro, reloj_asignado))

        if old_horario_id and old_horario_id != new_horario_id:
            db.cleanup_orphan_custom_schedule(cur, old_horario_id, emp_id)

        cur.execute("""
            UPDATE checadas
            SET nombre = ?, area = ?
            WHERE empresa_id = ? AND codigo_empleado = ?
        """, (nombre, area_nombre, emp_id, emp_no))
        conn.commit()
    except HTTPException:
        conn._conn.rollback()
        raise
    except Exception:
        conn._conn.rollback()
        raise
    finally:
        conn.close()

    return {
        "ok": True,
        "status": "success",
        "sucursal_id": target_suc_id,
        "horario_id": new_horario_id,
        "message": f"Colaborador #{emp_no} ({nombre}) guardado en el catálogo de la empresa."
    }


@app.get("/api/employees/template-csv")
async def api_employees_template_csv(
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    all_branches: bool = False,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Genera y descarga la plantilla CSV con BOM UTF-8 (utf-8-sig) pre-llenada con los
    empleados de la empresa (o filtrados por sucursal base).
    """
    allow_all = bool(all_branches or (sucursal_id == 0))
    emp_id, suc_id = db.resolve_user_scope(user["id"], empresa_id, sucursal_id, allow_all_branches=allow_all)
    conn = db.get_conn()
    branch_rows = conn.execute("SELECT id, nombre FROM sucursales WHERE empresa_id = ?", (emp_id,)).fetchall()
    branches_map = {int(b["id"]): b["nombre"] for b in branch_rows}

    conds = ["empresa_id = ?"]
    params: list = [emp_id]
    if suc_id:
        conds.append("sucursal_id = ?")
        params.append(suc_id)
    rows = sorted(
        conn.execute(
            f"""
            SELECT sucursal_id, codigo_empleado, nombre, codigo_contpaqi, area_nombre, puesto, turno, horario_id
            FROM empleados
            WHERE {' AND '.join(conds)}
            """,
            tuple(params)
        ).fetchall(),
        key=lambda r: db._natural_code_sort_key(r["codigo_empleado"])
    )
    tpl_rows = conn.execute(
        "SELECT id, nombre FROM horarios WHERE empresa_id = ? AND COALESCE(es_plantilla, 1) = 1",
        (emp_id,)
    ).fetchall()
    tpl_map = {int(t["id"]): t["nombre"] for t in tpl_rows}
    conn.close()

    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(["codigo_empleado", "nombre", "codigo_contpaqi", "area_nombre", "puesto", "turno", "horario_nombre", "sucursal_base"])
    for r in rows:
        hid = r["horario_id"] if "horario_id" in r.keys() else None
        h_name = tpl_map.get(int(hid), "") if hid is not None else ""
        b_name = branches_map.get(int(r["sucursal_id"] or 0), "")
        writer.writerow([
            str(r["codigo_empleado"] or "").strip(),
            str(r["nombre"] or "").strip(),
            str(r["codigo_contpaqi"] or "").strip(),
            str(r["area_nombre"] or "").strip(),
            str(r["puesto"] or "").strip(),
            str(r["turno"] or "").strip(),
            str(h_name or "").strip(),
            str(b_name or "").strip(),
        ])

    csv_bytes = buf.getvalue().encode("utf-8-sig")
    filename = f"plantilla_empleados_{'empresa_' + str(emp_id) if not suc_id else 'sucursal_' + str(suc_id)}.csv"
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


def _decode_csv_text(raw_bytes: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw_bytes.decode(enc).lstrip("\ufeff")
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("utf-8", errors="replace").lstrip("\ufeff")


def _parse_employees_csv_text(csv_text: str) -> list:
    lines = [ln for ln in csv_text.splitlines() if ln.strip()]
    if not lines:
        return []
    header_line = lines[0]
    delimiter = ";" if header_line.count(";") > header_line.count(",") else ","
    reader = csv.DictReader(io.StringIO(csv_text), delimiter=delimiter)
    if not reader.fieldnames:
        return []

    alias_map = {
        "codigo": "codigo_empleado",
        "id": "codigo_empleado",
        "id_reloj": "codigo_empleado",
        "area": "area_nombre",
        "contpaqi": "codigo_contpaqi",
        "horario": "horario_nombre"
    }
    normalized_rows = []
    for raw_row in reader:
        norm: Dict[str, Any] = {}
        for k, v in raw_row.items():
            if k is None:
                continue
            clean_k = str(k).strip().lower().lstrip("\ufeff")
            norm[clean_k] = v.strip() if isinstance(v, str) else v
        for alias_k, target_k in alias_map.items():
            if target_k not in norm and alias_k in norm:
                norm[target_k] = norm[alias_k]
        if any(str(val or "").strip() for val in norm.values()):
            normalized_rows.append(norm)
    return normalized_rows


@app.post("/api/employees/import-csv")
async def api_employees_import_csv(
    request: Request,
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Importa/actualiza colaboradores desde un archivo CSV (multipart/form-data o contenido texto),
    detectando automáticamente delimitador ',' o ';' y propagando nombre y área hacia checadas.
    """
    content_type = (request.headers.get("content-type") or "").lower()
    req_emp_id: Optional[Any] = empresa_id
    req_suc_id: Optional[Any] = sucursal_id
    csv_text = ""

    if "multipart/form-data" in content_type:
        form = await request.form()
        if req_emp_id is None and form.get("empresa_id"):
            req_emp_id = form.get("empresa_id")
        if req_suc_id is None and form.get("sucursal_id"):
            req_suc_id = form.get("sucursal_id")

        file_field = form.get("file")
        if file_field is None:
            for _, v in form.items():
                if hasattr(v, "read"):
                    file_field = v
                    break
        if file_field is not None and hasattr(file_field, "read"):
            raw_bytes = await file_field.read()
            csv_text = _decode_csv_text(raw_bytes)
        elif isinstance(form.get("csv_content"), str):
            csv_text = str(form.get("csv_content")).lstrip("\ufeff")
    elif "application/json" in content_type:
        payload = await request.json()
        if isinstance(payload, dict):
            req_emp_id = req_emp_id if req_emp_id is not None else payload.get("empresa_id")
            req_suc_id = req_suc_id if req_suc_id is not None else payload.get("sucursal_id")
            csv_text = str(payload.get("csv_content") or payload.get("csv") or "").lstrip("\ufeff")
    else:
        raw_bytes = await request.body()
        csv_text = _decode_csv_text(raw_bytes)

    if not csv_text.strip():
        raise HTTPException(status_code=400, detail="El archivo o contenido CSV está vacío.")

    parsed_rows = _parse_employees_csv_text(csv_text)
    if not parsed_rows or not any("codigo_empleado" in r for r in parsed_rows):
        raise HTTPException(
            status_code=400,
            detail="Formato CSV inválido. Asegúrate de conservar la columna 'codigo_empleado'."
        )

    parsed_suc_id = int(req_suc_id) if req_suc_id not in (None, "", "null") else None
    emp_id, suc_id = db.resolve_user_scope(
        user["id"],
        int(req_emp_id) if req_emp_id not in (None, "", "null") else None,
        parsed_suc_id,
        allow_all_branches=(parsed_suc_id == 0)
    )
    res = db.import_employees_from_csv_rows(emp_id, suc_id, parsed_rows)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo importar el CSV."))

    return {
        "ok": True,
        "status": "success",
        **res,
        "message": (
            f"Importación completada: {res['updated_employees']} actualizado(s), "
            f"{res['created_employees']} creado(s) y {res['updated_checkins']} checada(s) sincronizadas."
        )
    }


@app.delete("/api/employees/{emp_no}")
async def api_delete_employee(
    emp_no: str,
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_id, _ = db.resolve_user_scope(user["id"], empresa_id, sucursal_id, allow_all_branches=True)
    conn = db.get_conn()
    cur = conn.cursor()
    row = cur.execute(
        "SELECT id, horario_id FROM empleados WHERE empresa_id = ? AND codigo_empleado = ?",
        (emp_id, str(emp_no))
    ).fetchone()
    old_hid = row["horario_id"] if row and "horario_id" in row.keys() else None
    if row:
        cur.execute(
            """
            UPDATE areas
            SET responsable_empleado_id = NULL, responsable = 'Por asignar'
            WHERE empresa_id = ? AND responsable_empleado_id = ?
            """,
            (emp_id, int(row["id"]))
        )
    cur.execute(
        "DELETE FROM empleados WHERE empresa_id = ? AND codigo_empleado = ?",
        (emp_id, str(emp_no))
    )
    if old_hid:
        db.cleanup_orphan_custom_schedule(cur, old_hid, emp_id)
    conn.commit()
    conn.close()
    return {"ok": True, "status": "success"}


# --- HORARIOS FLEXIBLES MULTI-BLOQUE ---

@app.get("/api/schedules")
async def api_get_schedules(
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    include_custom: bool = False,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=(sucursal_id == 0)
    )
    if not emp_id:
        return {"status": "success", "schedules": []}
    schedules = db.get_schedules_for_branch(emp_id, suc_id, include_custom=include_custom)
    return {"status": "success", "schedules": schedules}


@app.post("/api/schedules")
async def api_save_schedule(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    req_emp_id = payload.get("empresa_id")
    req_suc_id = payload.get("sucursal_id")
    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, req_suc_id)
    if not emp_id or not suc_id:
        raise HTTPException(status_code=400, detail="Selecciona una empresa y sucursal válidas.")

    res = db.save_schedule(emp_id, suc_id, payload)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo guardar el horario."))
    return {
        "ok": True,
        "status": "success",
        "schedule": res["schedule"],
        "message": f"Horario '{res['schedule']['nombre']}' guardado correctamente."
    }


@app.post("/api/schedules/{schedule_id}/set-default")
async def api_set_default_schedule(
    schedule_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    conn = db.get_conn()
    row = conn.execute("SELECT empresa_id FROM horarios WHERE id = ?", (schedule_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Horario no encontrado.")
    if not db.user_has_company_access(user["id"], row["empresa_id"]):
        raise HTTPException(status_code=403, detail="Sin permiso para modificar este horario.")

    res = db.set_default_schedule(schedule_id, row["empresa_id"])
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo establecer como predeterminado."))
    sched = res["schedule"]
    return {
        "ok": True,
        "status": "success",
        "schedule": sched,
        "message": f"'{sched['nombre']}' ahora es el horario predeterminado de la sucursal."
    }


@app.delete("/api/schedules/{schedule_id}")
async def api_delete_schedule(
    schedule_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    conn = db.get_conn()
    row = conn.execute("SELECT empresa_id FROM horarios WHERE id = ?", (schedule_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Horario no encontrado.")
    if not db.user_has_company_access(user["id"], row["empresa_id"]):
        raise HTTPException(status_code=403, detail="Sin permiso para eliminar este horario.")

    res = db.delete_schedule(schedule_id, row["empresa_id"])
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo eliminar el horario."))
    unlinked = res.get("unlinked_employees", 0)
    msg = (
        f"Horario eliminado. {unlinked} colaborador(es) pasaron a heredar el horario de su área."
        if unlinked > 0
        else "Horario eliminado correctamente."
    )
    return {"ok": True, "status": "success", "unlinked_employees": unlinked, "message": msg}


# --- ÁREAS Y TURNOS ---

@app.get("/api/areas")
async def api_get_areas(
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
    default_tol = int(db.get_setting("tolerancia_minutos", 10, user_id=user["id"]) or 10)
    resolver = db.build_schedule_resolver(conn, emp_id, suc_id, default_tol=default_tol)
    areas = [_enrich_area(r, conn, resolver, branches_map) for r in conn.execute(f"SELECT * FROM areas WHERE {' AND '.join(conds)} ORDER BY id ASC", tuple(params)).fetchall()]
    conn.close()
    return {"status": "success", "areas": areas}


def _parse_optional_int_id(raw_val: Any, label: str) -> Optional[int]:
    if raw_val in (None, "", "null", "None"):
        return None
    try:
        parsed = int(raw_val)
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail=f"{label} inválido.")
    return parsed if parsed > 0 else None


@app.post("/api/areas")
async def api_create_area(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    req_emp_id = payload.get("empresa_id")
    req_suc_id = payload.get("sucursal_id")
    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, req_suc_id)

    area_id = payload.get("id")
    codigo = (payload.get("codigo") or "").strip().upper() or f"AREA-{os.urandom(2).hex().upper()}"
    nombre = (payload.get("nombre") or "").strip()
    responsable = (payload.get("responsable") or "Por asignar").strip()
    responsable_empleado_id = _parse_optional_int_id(payload.get("responsable_empleado_id"), "ID de jefe de área")
    area_padre_id = _parse_optional_int_id(payload.get("area_padre_id"), "ID de área superior")
    turno = (payload.get("turno") or "Matutino").strip()
    prefijo_id = str(payload.get("prefijo_id") or "").strip()
    ubicacion = (payload.get("reloj_asignado") or payload.get("ubicacion") or "Sucursal Activa").strip()

    if not nombre:
        raise HTTPException(status_code=400, detail="El nombre del área es obligatorio.")

    conn = db.get_conn()
    try:
        cur = conn.cursor()
        old_row = None
        if area_id:
            old_row = cur.execute(
                "SELECT id, nombre, sucursal_id, horario_id FROM areas WHERE id = ? AND empresa_id = ?",
                (int(area_id), emp_id)
            ).fetchone()
            if not old_row:
                raise HTTPException(status_code=404, detail="Área no encontrada.")

        if responsable_empleado_id is not None:
            mgr_row = cur.execute(
                "SELECT id, nombre FROM empleados WHERE id = ? AND empresa_id = ?",
                (responsable_empleado_id, emp_id)
            ).fetchone()
            if not mgr_row:
                raise HTTPException(status_code=400, detail="El jefe seleccionado no pertenece a esta empresa.")
            responsable = (mgr_row["nombre"] or "").strip() or "Por asignar"

        target_branch_for_parent = int(old_row["sucursal_id"]) if (old_row and old_row["sucursal_id"]) else int(suc_id or 1)
        ok_parent, parent_err = db.validate_area_parent(
            conn,
            emp_id,
            int(area_id) if area_id else None,
            area_padre_id,
            target_sucursal_id=target_branch_for_parent
        )
        if not ok_parent:
            raise HTTPException(status_code=400, detail=parent_err)

        raw_hid = payload.get("horario_id")
        has_inline_schedule = bool(
            raw_hid == "__simple__"
            or (payload.get("horario") is not None and str(payload.get("horario")).strip() != "")
            or (payload.get("hora_entrada") is not None and str(payload.get("hora_entrada")).strip() != "")
        )
        use_template = raw_hid not in (None, "", "__simple__", "null")

        if use_template:
            try:
                target_hid_int = int(raw_hid)
            except (ValueError, TypeError):
                raise HTTPException(status_code=400, detail="ID de horario inválido.")
            sched = db.get_schedule_by_id(target_hid_int, emp_id, conn=conn)
            if not sched:
                raise HTTPException(status_code=400, detail="El horario seleccionado no existe en esta empresa.")
            horario_id = int(sched["id"])
            horario = sched["resumen_corto"]
            dias_laborales = sched["dias_laborales"]
            tolerancia_min = int(sched["tolerancia_min"])
        elif not has_inline_schedule:
            target_suc = suc_id or (old_row["sucursal_id"] if old_row else 1) or 1
            default_hid = db.get_default_schedule_id_for_branch(conn, emp_id, target_suc)
            sched = db.get_schedule_by_id(default_hid, emp_id, conn=conn)
            horario_id = int(sched["id"])
            horario = sched["resumen_corto"]
            dias_laborales = sched["dias_laborales"]
            tolerancia_min = int(sched["tolerancia_min"])
        else:
            hora_in = (payload.get("hora_entrada") or "08:00").strip()
            hora_out = (payload.get("hora_salida") or "17:00").strip()
            horario_raw = payload.get("horario") or f"{hora_in} - {hora_out}"
            tolerancia_min = max(0, int(payload.get("tolerancia_min", 10)))
            dias_raw = str(payload.get("dias_laborales") or "1,2,3,4,5").strip()
            t_ent, t_sal = db.parse_horario(horario_raw)
            if not t_ent or not t_sal or t_ent >= t_sal:
                raise HTTPException(
                    status_code=400,
                    detail="El horario rápido debe tener formato HH:MM - HH:MM con entrada menor a salida."
                )
            dias_list = sorted({
                int(x.strip()) for x in dias_raw.split(",")
                if x.strip().isdigit() and 1 <= int(x.strip()) <= 7
            }) or [1, 2, 3, 4, 5]
            simple_blocks = [
                {
                    "dia_semana": d_num,
                    "hora_entrada": t_ent.strftime("%H:%M"),
                    "hora_salida": t_sal.strftime("%H:%M")
                }
                for d_num in dias_list
            ]
            target_edit_hid = None
            if old_row and old_row["horario_id"]:
                other_cnt = cur.execute(
                    "SELECT COUNT(*) as c FROM areas WHERE empresa_id = ? AND horario_id = ? AND id != ?",
                    (emp_id, int(old_row["horario_id"]), int(area_id))
                ).fetchone()["c"]
                if int(other_cnt) == 0:
                    target_edit_hid = int(old_row["horario_id"])

            save_res = db.save_schedule(
                emp_id,
                suc_id or (old_row["sucursal_id"] if old_row else 1),
                {
                    "id": target_edit_hid,
                    "nombre": f"{turno} — {nombre}",
                    "descripcion": f"Horario base de {nombre}",
                    "tolerancia_min": tolerancia_min,
                    "es_plantilla": 1,
                    "bloques": simple_blocks
                },
                conn=conn
            )
            if not save_res.get("ok"):
                raise HTTPException(status_code=400, detail=save_res.get("error", "No se pudo guardar el horario del área."))
            horario_id = int(save_res["id"])
            horario = save_res["schedule"]["resumen_corto"]
            dias_laborales = save_res["schedule"]["dias_laborales"]

        if area_id and old_row:
            cur.execute("""
                UPDATE areas
                SET codigo = ?, nombre = ?, responsable = ?, responsable_empleado_id = ?, area_padre_id = ?, turno = ?, horario = ?, tolerancia_min = ?, dias_laborales = ?, prefijo_id = ?, horario_id = ?, ubicacion = ?
                WHERE id = ? AND empresa_id = ?
            """, (codigo, nombre, responsable, responsable_empleado_id, area_padre_id, turno, horario, tolerancia_min, dias_laborales, prefijo_id, horario_id, ubicacion, int(area_id), emp_id))

            old_nombre = (old_row["nombre"] or "").strip()
            target_suc = old_row["sucursal_id"] or suc_id
            if old_nombre and old_nombre != nombre:
                cur.execute("""
                    UPDATE empleados SET area_nombre = ?
                    WHERE empresa_id = ? AND sucursal_id = ? AND area_nombre = ?
                """, (nombre, emp_id, target_suc, old_nombre))
                cur.execute("""
                    UPDATE checadas SET area = ?
                    WHERE empresa_id = ? AND area = ?
                      AND codigo_empleado IN (
                          SELECT codigo_empleado FROM empleados
                          WHERE empresa_id = ? AND sucursal_id = ? AND area_nombre = ?
                      )
                """, (nombre, emp_id, old_nombre, emp_id, target_suc, nombre))
                cur.execute("""
                    UPDATE relojes SET area_asignada = ?
                    WHERE empresa_id = ? AND sucursal_id = ? AND area_asignada = ?
                """, (nombre, emp_id, target_suc, old_nombre))
        else:
            cur.execute("""
                INSERT INTO areas (empresa_id, sucursal_id, codigo, nombre, responsable, responsable_empleado_id, area_padre_id, turno, horario, tolerancia_min, dias_laborales, prefijo_id, horario_id, ubicacion)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (emp_id, suc_id, codigo, nombre, responsable, responsable_empleado_id, area_padre_id, turno, horario, tolerancia_min, dias_laborales, prefijo_id, horario_id, ubicacion))
        conn.commit()
    except HTTPException:
        conn._conn.rollback()
        raise
    except Exception:
        conn._conn.rollback()
        raise
    finally:
        conn.close()
    return {"ok": True, "status": "success", "message": f"Área '{nombre}' guardada correctamente."}


@app.patch("/api/areas/{area_id}/hierarchy")
async def api_update_area_hierarchy(
    area_id: int,
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    conn = db.get_conn()
    try:
        area_row = conn.execute(
            "SELECT id, empresa_id, sucursal_id, nombre, responsable, responsable_empleado_id, area_padre_id FROM areas WHERE id = ?",
            (int(area_id),)
        ).fetchone()
        if not area_row:
            raise HTTPException(status_code=404, detail="Área no encontrada.")
        emp_id = int(area_row["empresa_id"] or 1)
        if not db.user_has_company_access(user["id"], emp_id):
            raise HTTPException(status_code=403, detail="Sin permiso para editar esta área.")

        responsable = area_row["responsable"] or "Por asignar"
        responsable_empleado_id = area_row["responsable_empleado_id"]
        if "responsable_empleado_id" in payload:
            responsable_empleado_id = _parse_optional_int_id(
                payload.get("responsable_empleado_id"),
                "ID de jefe de área"
            )
            if responsable_empleado_id is not None:
                mgr_row = conn.execute(
                    "SELECT id, nombre FROM empleados WHERE id = ? AND empresa_id = ?",
                    (responsable_empleado_id, emp_id)
                ).fetchone()
                if not mgr_row:
                    raise HTTPException(status_code=400, detail="El jefe seleccionado no pertenece a esta empresa.")
                responsable = (mgr_row["nombre"] or "").strip() or "Por asignar"
            else:
                responsable = "Por asignar"

        area_padre_id = area_row["area_padre_id"]
        if "area_padre_id" in payload:
            area_padre_id = _parse_optional_int_id(payload.get("area_padre_id"), "ID de área superior")
            ok_parent, parent_err = db.validate_area_parent(
                conn,
                emp_id,
                int(area_id),
                area_padre_id,
                target_sucursal_id=int(area_row["sucursal_id"] or 1)
            )
            if not ok_parent:
                raise HTTPException(status_code=400, detail=parent_err)

        conn.execute(
            """
            UPDATE areas
            SET responsable = ?, responsable_empleado_id = ?, area_padre_id = ?
            WHERE id = ? AND empresa_id = ?
            """,
            (responsable, responsable_empleado_id, area_padre_id, int(area_id), emp_id)
        )
        conn.commit()
    except HTTPException:
        conn._conn.rollback()
        raise
    except Exception:
        conn._conn.rollback()
        raise
    finally:
        conn.close()

    return {
        "ok": True,
        "status": "success",
        "message": "Jerarquía del área actualizada."
    }


@app.post("/api/areas/reapply-rules")
async def api_reapply_area_rules(
    payload: Dict[str, Any] = Body(default={}),
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Re-evalúa todos los empleados actuales de la sucursal activa aplicando la cascada
    de prefijos, reloj asignado y fallback de sucursal, propagando cambios a checadas.
    """
    req_emp_id = payload.get("empresa_id") if isinstance(payload, dict) and payload.get("empresa_id") is not None else empresa_id
    req_suc_id = payload.get("sucursal_id") if isinstance(payload, dict) and payload.get("sucursal_id") is not None else sucursal_id
    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, req_suc_id)
    res = db.reapply_area_rules_for_branch(empresa_id=emp_id, sucursal_id=suc_id)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudieron re-aplicar las reglas."))
    return {
        "ok": True,
        "status": "success",
        **res,
        "message": (
            f"Reglas aplicadas en sucursal: {res['updated_employees']} empleado(s) "
            f"y {res['updated_checkins']} checada(s) actualizados (de {res['total_employees']} colaboradores)."
        )
    }


@app.delete("/api/areas/{area_id}")
async def api_delete_area(
    area_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    conn = db.get_conn()
    area_row = conn.execute("SELECT empresa_id FROM areas WHERE id = ?", (area_id,)).fetchone()
    if not area_row or not db.user_has_company_access(user["id"], area_row["empresa_id"]):
        conn.close()
        raise HTTPException(status_code=403, detail="Sin permiso para eliminar esta área.")
    conn.execute(
        "UPDATE areas SET area_padre_id = NULL WHERE empresa_id = ? AND area_padre_id = ?",
        (int(area_row["empresa_id"]), int(area_id))
    )
    conn.execute("DELETE FROM areas WHERE id = ?", (area_id,))
    conn.commit()
    conn.close()
    return {"ok": True, "status": "success"}


# --- CONFIGURACIÓN Y PREFERENCIAS ---

@app.get("/api/settings")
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


@app.post("/api/settings")
async def api_update_settings(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    account_keys = {"operator_name", "operator_email", "operator_role", "operator_shift", "nombre", "email", "rol", "turno", "username", "new_password"}
    settings_payload = {k: v for k, v in payload.items() if k not in ("username", "new_password")}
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

@app.get("/api/email/config")
async def api_get_email_config(user: Dict[str, Any] = Depends(require_rh_active)):
    cfg = db.get_email_config(mask_password=True, user_id=user["id"])
    return {"status": "success", "config": cfg}


@app.post("/api/email/config")
async def api_update_email_config(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    updated = db.update_email_config(payload, user_id=user["id"])
    return {"status": "success", "config": updated, "message": "Configuración de correo actualizada correctamente."}


@app.post("/api/email/test")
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
    now_str = datetime.datetime.now().strftime("%d/%m/%Y %H:%M:%S")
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


@app.get("/api/reports/query")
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


@app.get("/api/reports/export-contpaqi")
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


@app.post("/api/reports/send-email")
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
        today_fmt = datetime.date.today().strftime("%d/%m/%Y")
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
        attachment_filename = f"reporte_{report_type}_{datetime.date.today().strftime('%Y%m%d')}.csv"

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
    today = datetime.date.today()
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


@app.post("/api/dashboard/send-period-report")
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

    today = datetime.date.today()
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


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=config.PORT)
