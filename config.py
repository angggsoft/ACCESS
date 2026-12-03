import logging
import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

# Cargar variables de entorno desde .env en la raíz del proyecto
env_path = Path(__file__).parent / ".env"
load_dotenv(dotenv_path=env_path)

# ==========================================
# BASE DE DATOS EN LA NUBE (POSTGRESQL / RAILWAY)
# ==========================================
RAW_DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
if RAW_DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = RAW_DATABASE_URL.replace("postgres://", "postgresql://", 1)
else:
    DATABASE_URL = RAW_DATABASE_URL

IS_POSTGRES = DATABASE_URL.startswith("postgresql://")
PORT = int(os.getenv("PORT", "8080"))
ENV_MODE = os.getenv("ENV_MODE", "production")
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")

# Ventana de renovación para Clave Dinámica de Invitación a Empresas (5 minutos = 300s)
TOTP_WINDOW_SECONDS = int(os.getenv("TOTP_WINDOW_SECONDS", "300"))
_raw_secret_key = os.getenv("SECRET_KEY", "").strip()
if _raw_secret_key:
    SECRET_KEY = _raw_secret_key
else:
    logging.warning(
        "SECRET_KEY no definida en entorno; se generó una clave efímera para esta sesión."
    )
    SECRET_KEY = secrets.token_urlsafe(48)

ALLOW_LEGACY_UNAUTHENTICATED_WEBHOOK = (
    os.getenv("ALLOW_LEGACY_UNAUTHENTICATED_WEBHOOK", "0").strip().lower()
    in ("1", "true", "yes")
)

_raw_cors_origins = os.getenv("CORS_ORIGINS", "").strip()
if _raw_cors_origins:
    CORS_ORIGINS = [o.strip().rstrip("/") for o in _raw_cors_origins.split(",") if o.strip()]
else:
    _default_origins = []
    if PUBLIC_BASE_URL:
        _default_origins.append(PUBLIC_BASE_URL)
    for _port in dict.fromkeys([PORT, 8080, 8000]):
        _default_origins.append(f"http://localhost:{_port}")
        _default_origins.append(f"http://127.0.0.1:{_port}")
    CORS_ORIGINS = list(dict.fromkeys(_default_origins))

# Terminal Hikvision ISAPI (Valores semilla opcionales)
HIK_HOST = os.getenv("HIK_HOST", "192.168.11.71")
HIK_PORT = int(os.getenv("HIK_PORT", "80"))
HIK_USER = os.getenv("HIK_USER", "admin")
HIK_PASS = os.getenv("HIK_PASS", "")

BASE_URL = f"http://{HIK_HOST}:{HIK_PORT}" if HIK_PORT != 80 else f"http://{HIK_HOST}"

# Credenciales de Red Wi-Fi (Etiqueta informativa)
WIFI_SSID = os.getenv("WIFI_SSID", "")
WIFI_PASS = os.getenv("WIFI_PASS", "")

# Configuración SMTP (Opcional - Notificaciones y Reportes)
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASS = os.getenv("SMTP_PASS", "")
SMTP_SENDER_NAME = os.getenv("SMTP_SENDER_NAME", "notificaciones@access.com")
SMTP_DEFAULT_RECIPIENT = os.getenv("SMTP_DEFAULT_RECIPIENT", "")
ADMIN_NOTIFICATION_EMAIL = os.getenv("ADMIN_NOTIFICATION_EMAIL", "").strip()
