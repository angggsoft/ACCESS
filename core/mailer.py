"""
ACCESS — Servicio de Envío de Correos y Generación de Reportes (SMTP)
Soporta Gmail (Contraseñas de aplicación), Outlook / Office 365 y servidores SMTP corporativos.
"""

import base64
import html
import io
import smtplib
import ssl
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication
from email.mime.image import MIMEImage
from email.utils import formatdate, formataddr
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, Optional

import requests
import config
import core.database as db

ASSETS_DIR = Path(__file__).parent.parent / "assets"


def _load_logo_png_bytes(ico_name: str, size: int = 96) -> Optional[bytes]:
    """Convierte un archivo .ico de assets/ a PNG en memoria para adjuntarlo vía CID en correos."""
    ico_path = ASSETS_DIR / ico_name
    if not ico_path.exists():
        return None
    try:
        from PIL import Image
        with Image.open(ico_path) as im:
            im = im.convert("RGBA")
            im = im.resize((size, size), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            im.save(buf, format="PNG")
            return buf.getvalue()
    except Exception:
        return None


def _render_email_icon_png(icon_name: str, size: int = 48) -> Optional[bytes]:
    """Genera un ícono PNG nítido (supersampling 4x) con trazo geométrico estilo Phosphor."""
    try:
        from PIL import Image, ImageDraw
        scale = 4
        S = size * scale  # 192x192
        im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        color = (63, 63, 70, 255)  # #3F3F46
        w = max(2, int(round(1.6 * scale * (size / 24))))  # ~13px at 192

        def p(x: float, y: float) -> tuple:
            return (x * S / 24.0, y * S / 24.0)

        if icon_name == "check":
            d.ellipse([p(3, 3), p(21, 21)], outline=color, width=w)
            d.line([p(8.2, 12.4), p(10.9, 15.1), p(16.0, 9.6)], fill=color, width=w, joint="curve")
        elif icon_name == "mail":
            d.rounded_rectangle([p(3, 5.2), p(21, 18.8)], radius=int(2.2 * S / 24), outline=color, width=w)
            d.line([p(3.6, 6.2), p(12, 13.0), p(20.4, 6.2)], fill=color, width=w, joint="curve")
        elif icon_name == "key":
            d.ellipse([p(3.2, 7.8), p(11.6, 16.2)], outline=color, width=w)
            d.line([p(11.4, 12.0), p(20.8, 12.0)], fill=color, width=w)
            d.line([p(16.8, 12.0), p(16.8, 15.6)], fill=color, width=w)
            d.line([p(20.2, 12.0), p(20.2, 15.6)], fill=color, width=w)
        elif icon_name == "user-plus":
            d.ellipse([p(6.2, 4.2), p(13.8, 11.8)], outline=color, width=w)
            d.arc([p(3.2, 13.6), p(16.8, 25.0)], start=195, end=345, fill=color, width=w)
            d.line([p(17.5, 10.5), p(21.5, 10.5)], fill=color, width=w)
            d.line([p(19.5, 8.5), p(19.5, 12.5)], fill=color, width=w)
        elif icon_name == "chart":
            d.line([p(3.5, 19.5), p(20.5, 19.5)], fill=color, width=w)
            d.rounded_rectangle([p(5.0, 12.0), p(8.5, 19.5)], radius=int(0.8 * S / 24), outline=color, width=w)
            d.rounded_rectangle([p(10.2, 8.2), p(13.8, 19.5)], radius=int(0.8 * S / 24), outline=color, width=w)
            d.rounded_rectangle([p(15.5, 4.8), p(19.0, 19.5)], radius=int(0.8 * S / 24), outline=color, width=w)
        else:
            return None

        im = im.resize((size, size), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="PNG")
        return buf.getvalue()
    except Exception:
        return None


def get_email_cid_png_bytes(cid: str) -> Optional[bytes]:
    """Devuelve los bytes PNG de un recurso CID usado en plantillas de correo."""
    cid = (cid or "").strip()
    if cid == "access-logo-extended":
        ext_path = ASSETS_DIR / "access_extended.png"
        return ext_path.read_bytes() if ext_path.exists() else None
    if cid == "access-logo-white":
        return _load_logo_png_bytes("access_light.ico", size=96)
    if cid == "access-logo-dark":
        return _load_logo_png_bytes("access_dark.ico", size=64)
    if cid.startswith("email-icon-"):
        icon_name = cid[len("email-icon-"):]
        if icon_name in ("check", "mail", "key", "user-plus", "chart"):
            return _render_email_icon_png(icon_name, size=48)
    return None


def _rewrite_cid_to_public_urls(html_content: str) -> str:
    """Reemplaza referencias cid: por URLs HTTPS públicas para envíos vía API HTTP (Brevo/Resend)."""
    if not html_content or "cid:" not in html_content:
        return html_content
    base_url = (getattr(config, "PUBLIC_BASE_URL", "") or "").strip().rstrip("/")
    if not base_url:
        return html_content
    out = html_content.replace("cid:access-logo-extended", f"{base_url}/assets/access_extended.png")
    for cid in (
        "access-logo-white",
        "access-logo-dark",
        "email-icon-check",
        "email-icon-mail",
        "email-icon-key",
        "email-icon-user-plus",
        "email-icon-chart",
    ):
        out = out.replace(f"cid:{cid}", f"{base_url}/api/public/email-cid/{cid}.png")
    return out


def _send_via_brevo(
    api_key: str,
    sender_name: str,
    sender_email: str,
    to_email: str,
    subject: str,
    html_content: str,
    text_content: str,
    attachment_filename: Optional[str] = None,
    attachment_bytes: Optional[bytes] = None,
) -> Dict[str, Any]:
    """Envía correos por API HTTP de Brevo (puerto 443, plan gratuito 300/día)."""
    payload: Dict[str, Any] = {
        "sender": {"name": sender_name or "ACCESS", "email": sender_email},
        "to": [{"email": to_email}],
        "subject": subject,
        "htmlContent": html_content,
        "textContent": text_content,
    }
    if attachment_filename and attachment_bytes:
        payload["attachment"] = [{
            "name": attachment_filename,
            "content": base64.b64encode(attachment_bytes).decode("ascii"),
        }]
    try:
        resp = requests.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={
                "api-key": api_key,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json=payload,
            timeout=15,
        )
        if 200 <= resp.status_code < 300:
            return {"ok": True, "message": f"Correo enviado exitosamente vía Brevo a {to_email}"}
        try:
            err_json = resp.json()
            err_msg = err_json.get("message") or err_json.get("code") or resp.text
        except Exception:
            err_msg = resp.text
        return {"ok": False, "error": f"Brevo API ({resp.status_code}): {err_msg}"}
    except Exception as e:
        return {"ok": False, "error": f"Error de conexión con Brevo API: {str(e)}"}


def _send_via_resend(
    api_key: str,
    sender_name: str,
    sender_email: str,
    to_email: str,
    subject: str,
    html_content: str,
    text_content: str,
    attachment_filename: Optional[str] = None,
    attachment_bytes: Optional[bytes] = None,
) -> Dict[str, Any]:
    """Envía correos por API HTTP de Resend (puerto 443, plan gratuito 3,000/mes)."""
    payload: Dict[str, Any] = {
        "from": formataddr((sender_name or "ACCESS", sender_email)),
        "to": [to_email],
        "subject": subject,
        "html": html_content,
        "text": text_content,
    }
    if attachment_filename and attachment_bytes:
        payload["attachments"] = [{
            "filename": attachment_filename,
            "content": base64.b64encode(attachment_bytes).decode("ascii"),
        }]
    try:
        resp = requests.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=15,
        )
        if 200 <= resp.status_code < 300:
            return {"ok": True, "message": f"Correo enviado exitosamente vía Resend a {to_email}"}
        try:
            err_json = resp.json()
            err_msg = err_json.get("message") or err_json.get("name") or resp.text
        except Exception:
            err_msg = resp.text
        return {"ok": False, "error": f"Resend API ({resp.status_code}): {err_msg}"}
    except Exception as e:
        return {"ok": False, "error": f"Error de conexión con Resend API: {str(e)}"}


def send_email_message(
    to_email: str,
    subject: str,
    html_content: str,
    text_content: Optional[str] = None,
    attachment_filename: Optional[str] = None,
    attachment_bytes: Optional[bytes] = None,
    config_override: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """
    Envía un correo electrónico mediante el proveedor configurado (Brevo API, Resend API o SMTP).
    """
    cfg = config_override or db.get_email_config(mask_password=False)

    provider = (cfg.get("email_provider") or "SMTP").strip().upper()
    host = (cfg.get("smtp_host") or "").strip()
    port = int(cfg.get("smtp_port") or 587)
    user = (cfg.get("smtp_user") or "").strip()
    password = (cfg.get("smtp_password") or "").strip()
    security = (cfg.get("smtp_security") or "STARTTLS").strip().upper()
    sender_name = (cfg.get("remitente_nombre") or "notificaciones@access.com").strip()
    raw_sender_email = (cfg.get("remitente_email") or "").strip()
    sender_email = raw_sender_email if ("@" in raw_sender_email) else user
    plain_fallback = text_content or "Por favor visualice este correo en un cliente compatible con HTML."

    if not to_email or "@" not in to_email:
        return {"ok": False, "error": "El correo destinatario no es válido."}

    if provider in ("BREVO", "RESEND"):
        if not password:
            return {"ok": False, "error": f"Falta la API Key de {provider}."}
        if "@" not in sender_email:
            return {"ok": False, "error": "Debes indicar un correo remitente válido verificado."}
        resolved_html = _rewrite_cid_to_public_urls(html_content)
        if provider == "BREVO":
            return _send_via_brevo(
                api_key=password,
                sender_name=sender_name,
                sender_email=sender_email,
                to_email=to_email,
                subject=subject,
                html_content=resolved_html,
                text_content=plain_fallback,
                attachment_filename=attachment_filename,
                attachment_bytes=attachment_bytes,
            )
        return _send_via_resend(
            api_key=password,
            sender_name=sender_name,
            sender_email=sender_email,
            to_email=to_email,
            subject=subject,
            html_content=resolved_html,
            text_content=plain_fallback,
            attachment_filename=attachment_filename,
            attachment_bytes=attachment_bytes,
        )

    if not host:
        return {"ok": False, "error": "No se ha configurado el servidor SMTP (Host)."}
    if not user or not password:
        return {"ok": False, "error": "Faltan credenciales de correo (Usuario o Contraseña de aplicación)."}
    if "@" not in sender_email:
        return {"ok": False, "error": "El Usuario / Correo Remitente debe ser una dirección de correo válida con dominio (ej. correo@empresa.com)."}

    # Crear el mensaje MIME
    msg = MIMEMultipart("mixed")
    msg["From"] = formataddr((sender_name, sender_email))
    msg["To"] = to_email
    msg["Subject"] = subject
    msg["Date"] = formatdate(localtime=True)

    # Contenedor alternativo para texto plano y HTML
    msg_alt = MIMEMultipart("alternative")
    plain_fallback = text_content or "Por favor visualice este correo en un cliente compatible con HTML."
    msg_alt.attach(MIMEText(plain_fallback, "plain", "utf-8"))
    msg_alt.attach(MIMEText(html_content, "html", "utf-8"))

    # Adjuntar logos inline vía CID si la plantilla los referencia
    cid_assets = [
        ("access-logo-white", "access_light.ico", 96),
        ("access-logo-dark", "access_dark.ico", 64),
    ]
    inline_images = []
    for cid, filename, px in cid_assets:
        if f"cid:{cid}" in (html_content or ""):
            png_bytes = _load_logo_png_bytes(filename, size=px)
            if png_bytes:
                img_part = MIMEImage(png_bytes, _subtype="png")
                img_part.add_header("Content-ID", f"<{cid}>")
                img_part.add_header("Content-Disposition", "inline", filename=f"{cid}.png")
                inline_images.append(img_part)

    if "cid:access-logo-extended" in (html_content or ""):
        ext_path = ASSETS_DIR / "access_extended.png"
        if ext_path.exists():
            img_part = MIMEImage(ext_path.read_bytes(), _subtype="png")
            img_part.add_header("Content-ID", "<access-logo-extended>")
            img_part.add_header("Content-Disposition", "inline", filename="access-logo-extended.png")
            inline_images.append(img_part)

    for icon_name in ("check", "mail", "key", "user-plus", "chart"):
        cid = f"email-icon-{icon_name}"
        if f"cid:{cid}" in (html_content or ""):
            icon_bytes = _render_email_icon_png(icon_name, size=48)
            if icon_bytes:
                img_part = MIMEImage(icon_bytes, _subtype="png")
                img_part.add_header("Content-ID", f"<{cid}>")
                img_part.add_header("Content-Disposition", "inline", filename=f"{cid}.png")
                inline_images.append(img_part)

    if inline_images:
        msg_related = MIMEMultipart("related")
        msg_related.attach(msg_alt)
        for img_part in inline_images:
            msg_related.attach(img_part)
        msg.attach(msg_related)
    else:
        msg.attach(msg_alt)

    # Adjuntar archivo si existe
    if attachment_filename and attachment_bytes:
        part = MIMEApplication(attachment_bytes, Name=attachment_filename)
        part["Content-Disposition"] = f'attachment; filename="{attachment_filename}"'
        msg.attach(part)

    try:
        if security == "SSL/TLS" or port == 465:
            context = ssl.create_default_context()
            with smtplib.SMTP_SSL(host, port, context=context, timeout=15) as server:
                server.login(user, password)
                server.sendmail(sender_email, [to_email], msg.as_string())
        else:
            with smtplib.SMTP(host, port, timeout=15) as server:
                server.ehlo()
                if security != "NONE":
                    context = ssl.create_default_context()
                    server.starttls(context=context)
                    server.ehlo()
                server.login(user, password)
                server.sendmail(sender_email, [to_email], msg.as_string())

        return {"ok": True, "message": f"Correo enviado exitosamente a {to_email}"}

    except smtplib.SMTPAuthenticationError as e:
        return {
            "ok": False,
            "error": "Fallo de autenticación con el servidor SMTP. "
                     "Verifica que el usuario y la contraseña de aplicación sean correctos. "
                     f"Detalle: {e}"
        }
    except smtplib.SMTPConnectError as e:
        return {
            "ok": False,
            "error": f"No se pudo conectar al servidor SMTP {host}:{port}. Revisa el host y puerto. Detalle: {e}"
        }
    except Exception as e:
        return {
            "ok": False,
            "error": f"Error al conectar o enviar el correo: {str(e)}"
        }


# ==========================================
# PLANTILLAS DE CORREO — Estilo "tarjeta de login" de ACCESS
# Fondo gris sedoso, logo superior, tarjeta blanca redondeada, ícono en cuadro gris,
# título centrado, botones tipo píldora y casillas individuales para códigos.
# ==========================================

_FONT = "'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
_MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"


def _esc(value: Any) -> str:
    return html.escape(str(value if value is not None else ""))


def _email_button(label: str, url: str) -> str:
    if not url:
        return ""
    return f"""
    <table role="presentation" cellspacing="0" cellpadding="0" style="margin: 22px auto 0 auto;">
        <tr>
            <td style="background-color: #18181B; border-radius: 999px;">
                <a href="{_esc(url)}" style="display: inline-block; padding: 13px 30px; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 700; border-radius: 999px; font-family: {_FONT};">{_esc(label)}</a>
            </td>
        </tr>
    </table>
    """


def _email_field(label: str, value: str, mono: bool = True) -> str:
    family = f"font-family: {_MONO};" if mono else ""
    return f"""
    <tr>
        <td style="padding: 5px 0;">
            <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #A1A1AA; margin: 0 0 4px 12px; text-align: left;">{_esc(label)}</div>
            <div style="padding: 10px 16px; border: 1px solid #E4E4E7; border-radius: 16px; background-color: #FFFFFF; {family} font-size: 12px; color: #18181B; word-break: break-all; text-align: left;">{_esc(value)}</div>
        </td>
    </tr>
    """


def _email_fields_block(fields: list) -> str:
    rows = "".join(_email_field(lbl, val) for lbl, val in fields)
    return f"""
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top: 18px;">
        {rows}
    </table>
    """


def _email_otp_boxes(code: str) -> str:
    digits = list(str(code or "").strip())[:6]
    cells = "".join(
        f"""
        <td align="center" style="padding: 0 3px;">
            <div style="width: 100%; min-width: 42px; height: 52px; line-height: 52px; text-align: center; border: 1px solid #E4E4E7; border-radius: 16px; background-color: #FFFFFF; font-family: {_MONO}; font-size: 22px; font-weight: 800; color: #18181B;">{_esc(d)}</div>
        </td>
        """
        for d in digits
    )
    return f"""
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top: 20px;">
        <tr>{cells}</tr>
    </table>
    """


def _email_card(
    title: str,
    subtitle: str,
    body_html: str,
    icon: str = "mail",
    preheader: str = "",
    max_width: int = 440,
    page_title: str = "ACCESS"
) -> str:
    """Carcasa común: fondo gris, logo, tarjeta blanca redondeada con ícono limpio + título centrado."""
    pre = (
        f'<div style="display: none; max-height: 0; overflow: hidden; opacity: 0; color: transparent;">{_esc(preheader)}</div>'
        if preheader else ""
    )
    icon_img = f'<img src="cid:email-icon-{_esc(icon)}" width="26" height="26" alt="" style="display: block; margin: 0 auto; border: 0;" />'
    return f"""<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{_esc(page_title)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #ECEEF2; font-family: {_FONT}; color: #18181B;">
    {pre}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ECEEF2;">
        <tr>
            <td align="center" style="padding: 34px 14px;">

                <!-- LOGO -->
                <img src="cid:access-logo-extended" width="136" height="28" alt="Access" style="display: block; margin: 0 auto 22px auto; border: 0;" />

                <!-- TARJETA -->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: {max_width}px; background-color: #FFFFFF; border: 1px solid #E4E4E7; border-radius: 28px;">
                    <tr>
                        <td align="center" style="padding: 34px 30px 32px 30px;">
                            <table role="presentation" cellspacing="0" cellpadding="0" style="margin: 0 auto;">
                                <tr>
                                    <td align="center" valign="middle" style="text-align: center; vertical-align: middle;">{icon_img}</td>
                                </tr>
                            </table>
                            <h1 style="margin: 14px 0 0 0; font-size: 19px; font-weight: 800; letter-spacing: -0.3px; color: #18181B; text-align: center;">{title}</h1>
                            <p style="margin: 6px 0 0 0; font-size: 12px; line-height: 1.55; color: #71717A; text-align: center;">{subtitle}</p>
                            {f'<div style="text-align: center;">{body_html}</div>' if body_html else ''}
                        </td>
                    </tr>
                </table>

                <!-- PIE -->
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin: 20px auto 0 auto;">
                    <tr>
                        <td style="font-size: 11px; color: #A1A1AA; text-align: center;">
                            <strong style="color: #71717A;">ACCESS</strong> by <strong style="color: #71717A;">quodo</strong>
                        </td>
                    </tr>
                </table>

            </td>
        </tr>
    </table>
</body>
</html>
"""


def generate_test_email_html(
    smtp_host: str,
    sender_email: str,
    recipient_email: str,
    now_str: Optional[str] = None
) -> str:
    """Plantilla de prueba SMTP minimalista."""
    return _email_card(
        title="Prueba de correo exitosa",
        subtitle="La configuración SMTP funciona correctamente.",
        body_html="",
        icon="check",
        preheader="Prueba de conexión SMTP exitosa.",
        page_title="Prueba SMTP — ACCESS",
    )


def generate_report_html(
    report_title: str,
    filters_desc: str,
    summary_kpis: list,
    headers: list,
    rows: list,
    notes: Optional[str] = None
) -> str:
    """
    Genera una plantilla HTML ejecutiva alineada al diseño monocromático de ACCESS.
    """
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S")

    # Tarjetas de KPI agrupadas en filas de máximo 4 tarjetas
    kpis_rows_html = ""
    if summary_kpis:
        for i in range(0, len(summary_kpis), 4):
            chunk = summary_kpis[i:i + 4]
            cells = ""
            col_w = int(100 / max(len(chunk), 1))
            for k in chunk:
                val_str = str(k.get("value", "0"))
                lbl_str = str(k.get("label", ""))
                is_retardo_kpi = "RETARDO" in lbl_str.upper() and val_str not in ("0", "0.0", "")
                val_color = "#E11D48" if is_retardo_kpi else "#18181B"
                cells += f"""
                <td width="{col_w}%" style="padding: 4px; vertical-align: top;">
                    <div style="background-color: #FFFFFF; border: 1px solid #E4E4E7; border-radius: 16px; padding: 14px 16px;">
                        <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #71717A; font-weight: 700; margin-bottom: 6px;">{lbl_str}</div>
                        <div style="font-size: 22px; font-weight: 900; color: {val_color}; font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; line-height: 1.1;">{val_str}</div>
                        {f'<div style="font-size: 10px; color: #A1A1AA; margin-top: 4px;">{k.get("hint", "")}</div>' if k.get("hint") else ''}
                    </div>
                </td>
                """
            kpis_rows_html += f"<tr>{cells}</tr>"

    # Encabezados de tabla estilo ViewReportes
    table_headers_html = "".join([
        f'<th style="background-color: #F4F4F5; color: #71717A; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; padding: 11px 12px; text-align: left; border-bottom: 1px solid #E4E4E7;">{h}</th>'
        for h in headers
    ])

    table_rows_html = ""
    for idx, r in enumerate(rows[:200]):
        bg_color = "#FFFFFF" if idx % 2 == 0 else "#FAFAFA"
        cells_html = ""
        for cell_idx, c in enumerate(r):
            c_str = str(c)
            c_upper = c_str.upper()
            text_color = "#3F3F46"
            font_weight = "500"
            if cell_idx == 0:
                text_color = "#18181B"
                font_weight = "700"
            elif "RETARDO" in c_upper:
                text_color = "#E11D48"
                font_weight = "700"
            elif "ASISTENCIA PUNTUAL" in c_upper or "VÁLIDO" in c_upper or c_upper == "ONLINE":
                text_color = "#18181B"
                font_weight = "700"
            elif "SIN REGISTROS" in c_upper or "REBOTE" in c_upper:
                text_color = "#A1A1AA"
                font_weight = "600"
            cells_html += f'<td style="padding: 10px 12px; font-size: 12px; color: {text_color}; font-weight: {font_weight}; border-bottom: 1px solid #F4F4F5;">{c_str}</td>'
        table_rows_html += f'<tr style="background-color: {bg_color};">{cells_html}</tr>'

    notes_section = ""
    if notes and notes.strip():
        notes_section = f"""
        <div style="margin-top: 16px; margin-bottom: 16px; padding: 14px 18px; background-color: #F4F4F5; border: 1px solid #E4E4E7; border-left: 4px solid #18181B; border-radius: 12px; color: #27272A; font-size: 12px; line-height: 1.5;">
            <strong style="color: #18181B;">&#9998; Nota adjunta:</strong> {notes.strip()}
        </div>
        """

    return f"""
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <title>{report_title}</title>
    </head>
    <body style="margin: 0; padding: 34px 14px; background-color: #ECEEF2; font-family: 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #18181B;">
        <img src="cid:access-logo-extended" width="136" height="28" alt="Access" style="display: block; margin: 0 auto 22px auto; border: 0;" />
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 840px; margin: 0 auto; background-color: #FFFFFF; border-radius: 28px; border: 1px solid #E4E4E7; overflow: hidden;">
            <!-- HEADER -->
            <tr>
                <td align="center" style="padding: 32px 30px 20px 30px; background-color: #FFFFFF; text-align: center;">
                    <table role="presentation" cellspacing="0" cellpadding="0" style="margin: 0 auto;">
                        <tr>
                            <td align="center" valign="middle" style="text-align: center; vertical-align: middle;"><img src="cid:email-icon-chart" width="24" height="24" alt="" style="display: block; margin: 0 auto; border: 0;" /></td>
                        </tr>
                    </table>
                    <h1 style="margin: 14px 0 0 0; font-size: 19px; font-weight: 800; color: #18181B; letter-spacing: -0.3px;">{report_title}</h1>
                    <p style="margin: 6px 0 0 0; font-size: 12px; color: #71717A;">{filters_desc} · {now_str}</p>
                </td>
            </tr>

            <!-- CONTENIDO -->
            <tr>
                <td style="padding: 24px 28px;">
                    <!-- KPIS -->
                    {f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom: 18px;">{kpis_rows_html}</table>' if kpis_rows_html else ''}

                    {notes_section}

                    <!-- TABLA DE REGISTROS -->
                    <div style="margin-top: 16px; border: 1px solid #E4E4E7; border-radius: 16px; overflow: hidden; background-color: #FFFFFF;">
                        <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse: collapse;">
                            <thead>
                                <tr>
                                    {table_headers_html}
                                </tr>
                            </thead>
                            <tbody>
                                {table_rows_html}
                            </tbody>
                        </table>
                    </div>
                    {f'<p style="font-size: 11px; color: #71717A; margin-top: 10px;">Mostrando las primeras {min(len(rows), 200)} filas en el correo. El reporte completo está disponible en el archivo CSV adjunto.</p>' if len(rows) > 200 else ''}
                </td>
            </tr>

            <!-- FOOTER -->
            <tr>
                <td style="padding: 18px 28px; background-color: #FFFFFF; border-top: 1px solid #F4F4F5; text-align: center; font-size: 11px; color: #A1A1AA;">
                    Reporte generado automáticamente por <strong style="color: #71717A;">ACCESS</strong> by <strong style="color: #71717A;">quodo</strong>
                </td>
            </tr>
        </table>
    </body>
    </html>
    """


def generate_dashboard_summary_email_text(
    company_name: str,
    branch_scope_label: str,
    period_label: str,
    date_range_label: str,
    kpis: Dict[str, Any],
    by_branch: list,
    employee_rows: list,
    notes: Optional[str] = None
) -> str:
    """Genera versión en texto plano del reporte automático por periodo."""
    lines = [
        f"ACCESS — Reporte Automático de Asistencia ({period_label})",
        f"Empresa: {company_name}",
        f"Alcance: {branch_scope_label}",
        f"Rango: {date_range_label}",
        "",
        "RESUMEN DEL PERIODO:",
        f"- Checadas válidas: {kpis.get('valid_checkins', 0)} (de {kpis.get('total_checkins', 0)} eventos)",
        f"- Colaboradores presentes: {kpis.get('present_employees', 0)} / {kpis.get('total_employees', 0)} ({kpis.get('coverage_pct', 0)}% cobertura)",
        f"- Incidencias: {kpis.get('total_retardos', 0)} retardo(s), {kpis.get('total_incompletos', 0)} incompleto(s), {kpis.get('total_faltas', 0)} falta(s)",
        f"- Horas trabajadas: {kpis.get('total_horas', 0)}h | Relojes en línea: {kpis.get('relojes_online', 0)}/{kpis.get('relojes_total', 0)}",
    ]

    if notes and notes.strip():
        lines.extend(["", f"Nota adjunta: {notes.strip()}"])

    if by_branch and len(by_branch) > 1:
        lines.extend(["", "DESGLOSE POR SUCURSAL:"])
        for b in by_branch:
            lines.append(
                f"- {b.get('nombre', '')}: {b.get('valid_checkins', 0)} checadas | "
                f"{b.get('present_employees', 0)}/{b.get('employees_count', 0)} presentes | "
                f"{b.get('devices_online', 0)}/{b.get('devices_total', 0)} relojes"
            )

    if employee_rows:
        sorted_emps = sorted(
            employee_rows,
            key=lambda e: (
                -((int(e.get("retardos") or 0) + int(e.get("faltas") or 0) + int(e.get("dias_incompletos") or 0)) > 0),
                -(int(e.get("retardos") or 0) + int(e.get("faltas") or 0) + int(e.get("dias_incompletos") or 0)),
                -int(e.get("total_validas") or 0),
                str(e.get("codigo_empleado") or "")
            )
        )
        lines.extend(["", "COLABORADORES E INCIDENCIAS (TOP 15):"])
        for emp in sorted_emps[:15]:
            lines.append(
                f"- #{emp.get('codigo_empleado', '')} {emp.get('nombre', '')} "
                f"({emp.get('area_nombre', '')}): {emp.get('dias_asistidos', 0)}d, "
                f"{emp.get('horas_trabajadas', 0)}h, {emp.get('retardos', 0)} ret. — {emp.get('estatus', '')}"
            )

    return "\n".join(lines)


def generate_dashboard_summary_email_html(
    company_name: str,
    branch_scope_label: str,
    period_label: str,
    date_range_label: str,
    kpis: Dict[str, Any],
    by_branch: list,
    daily_series: list,
    employee_rows: list,
    notes: Optional[str] = None,
    has_csv_attachment: bool = True
) -> str:
    """
    Plantilla HTML ejecutiva para el reporte automático de Inicio por periodo,
    alineada a la línea de diseño limpia y monocromática del Dashboard de Inicio.
    """
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M")
    esc = lambda v: html.escape(str(v if v is not None else ""))
    mono = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"

    comp_esc = esc(company_name or "Empresa")
    branch_esc = esc(branch_scope_label or "Todas las sucursales")
    period_esc = esc(period_label or "14 días")
    range_esc = esc(date_range_label or "")

    valid_chk = int(kpis.get("valid_checkins") or 0)
    total_chk = int(kpis.get("total_checkins") or 0)
    present_emp = int(kpis.get("present_employees") or 0)
    total_emp = int(kpis.get("total_employees") or 0)
    coverage_pct = kpis.get("coverage_pct", 0)
    tot_ret = int(kpis.get("total_retardos") or 0)
    tot_inc = int(kpis.get("total_incompletos") or 0)
    tot_fal = int(kpis.get("total_faltas") or 0)
    tot_hrs = kpis.get("total_horas", 0)
    rel_on = int(kpis.get("relojes_online") or 0)
    rel_tot = int(kpis.get("relojes_total") or 0)

    ret_color = "#E11D48" if tot_ret > 0 else "#18181B"

    def kpi_card(value: str, title: str, subtitle: str, value_color: str = "#18181B") -> str:
        return f"""
        <td width="25%" style="padding: 5px; vertical-align: top;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #FFFFFF; border: 1px solid #E4E4E7; border-radius: 20px;">
                <tr>
                    <td style="padding: 16px 16px;">
                        <div style="font-size: 30px; font-weight: 900; color: {value_color}; letter-spacing: -0.8px; line-height: 1; font-family: 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">{esc(value)}</div>
                        <div style="font-size: 13px; font-weight: 700; color: #18181B; margin-top: 8px; line-height: 1.2;">{esc(title)}</div>
                        <div style="font-size: 11px; color: #A1A1AA; margin-top: 2px; line-height: 1.3;">{esc(subtitle)}</div>
                    </td>
                </tr>
            </table>
        </td>
        """

    kpis_html = f"""
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom: 14px;">
        <tr>
            {kpi_card(str(valid_chk), "Checadas", f"válidas · {period_label} ({total_chk} ev.)")}
            {kpi_card(str(present_emp), "Presentes", f"de {total_emp} empleados ({coverage_pct}%)")}
            {kpi_card(str(tot_ret), "Retardos", f"{tot_inc} incomp. · {tot_fal} faltas", ret_color)}
            {kpi_card(f"{rel_on}/{rel_tot}", "Relojes", f"{tot_hrs}h trabajadas")}
        </tr>
    </table>
    """

    notes_section = ""
    if notes and notes.strip():
        notes_section = f"""
        <div style="margin-bottom: 16px; padding: 14px 18px; background-color: #FFFFFF; border: 1px solid #E4E4E7; border-left: 3px solid #00A5FF; border-radius: 16px; color: #27272A; font-size: 12px; line-height: 1.5;">
            <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: #71717A; margin-bottom: 4px;">Mensaje adjunto</div>
            <div>{esc(notes.strip())}</div>
        </div>
        """

    branch_section = ""
    if by_branch and len(by_branch) > 1:
        b_cards_html = ""
        for idx, br in enumerate(by_branch):
            dev_tot = int(br.get("devices_total") or 0)
            dev_on = int(br.get("devices_online") or 0)
            if dev_tot == 0:
                pill_bg, pill_fg = "#F4F4F5", "#71717A"
            elif dev_on > 0:
                pill_bg, pill_fg = "#ECFDF5", "#047857"
            else:
                pill_bg, pill_fg = "#FFF1F2", "#E11D48"

            b_cards_html += f"""
            <td style="padding: 4px; vertical-align: top;">
                <div style="background-color: #FFFFFF; border: 1px solid #E4E4E7; border-radius: 16px; padding: 10px 13px;">
                    <div style="font-size: 12px; font-weight: 700; color: #18181B; margin-bottom: 4px;">{esc(br.get("nombre", ""))}</div>
                    <div style="font-size: 11px; color: #52525B; font-family: {mono};">
                        <strong style="color: #18181B;">{int(br.get("valid_checkins") or 0)}</strong> checadas
                        <span style="color: #A1A1AA;">· {int(br.get("employees_count") or 0)} emp</span>
                    </div>
                    <div style="margin-top: 6px;">
                        <span style="display: inline-block; background-color: {pill_bg}; color: {pill_fg}; font-size: 10px; font-weight: 700; font-family: {mono}; padding: 2px 8px; border-radius: 999px;">
                            {dev_on}/{dev_tot} rel.
                        </span>
                    </div>
                </div>
            </td>
            """
        branch_section = f"""
        <div style="margin-bottom: 16px;">
            <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.7px; color: #A1A1AA; margin-bottom: 6px; padding-left: 2px;">
                Por sucursal ({period_esc})
            </div>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                    {b_cards_html}
                </tr>
            </table>
        </div>
        """

    daily_section = ""
    if daily_series:
        max_day_cnt = max((int(d.get("count") or 0) for d in daily_series), default=0)
        bars_html = ""
        for item in daily_series:
            d_label = esc(item.get("day", ""))
            cnt = int(item.get("count") or 0)
            if cnt == 0 or max_day_cnt == 0:
                bar_cell = '<div style="height: 8px; width: 4px; background-color: #E4E4E7; border-radius: 999px;"></div>'
            else:
                pct = max(4, int(round((cnt / max_day_cnt) * 100)))
                bar_color = "#00A5FF" if cnt == max_day_cnt else "#18181B"
                bar_cell = f'<div style="height: 8px; width: {pct}%; background-color: {bar_color}; border-radius: 999px;"></div>'
            bars_html += f"""
            <tr>
                <td width="88" style="padding: 4px 10px 4px 0; font-size: 11px; color: #71717A; font-family: {mono}; white-space: nowrap;">{d_label}</td>
                <td style="padding: 4px 8px; vertical-align: middle;">
                    <div style="width: 100%; background-color: #F4F4F5; border-radius: 999px; overflow: hidden;">
                        {bar_cell}
                    </div>
                </td>
                <td width="38" style="padding: 4px 0 4px 8px; font-size: 11px; font-weight: 700; color: #18181B; font-family: {mono}; text-align: right; white-space: nowrap;">{cnt}</td>
            </tr>
            """
        daily_section = f"""
        <div style="margin-bottom: 16px; background-color: #FFFFFF; border: 1px solid #E4E4E7; border-radius: 20px; overflow: hidden;">
            <div style="padding: 16px 20px 10px 20px; border-bottom: 1px solid #F4F4F5;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    <tr>
                        <td style="vertical-align: middle;">
                            <span style="font-size: 14px; font-weight: 700; color: #18181B;">Tráfico de asistencia</span>
                            <span style="display: inline-block; margin-left: 6px; font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background-color: #F4F4F5; color: #3F3F46; font-family: {mono};">{period_esc}</span>
                            <div style="font-size: 11px; color: #A1A1AA; margin-top: 2px;">Checadas válidas confirmadas por terminal biométrica</div>
                        </td>
                        <td style="text-align: right; vertical-align: middle; font-size: 12px; color: #71717A;">
                            Total: <strong style="color: #18181B; font-family: {mono};">{valid_chk}</strong> checadas
                        </td>
                    </tr>
                </table>
            </div>
            <div style="padding: 12px 20px 16px 20px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    {bars_html}
                </table>
            </div>
        </div>
        """

    employees_section = ""
    if employee_rows:
        sorted_emps = sorted(
            employee_rows,
            key=lambda e: (
                -((int(e.get("retardos") or 0) + int(e.get("faltas") or 0) + int(e.get("dias_incompletos") or 0)) > 0),
                -(int(e.get("retardos") or 0) + int(e.get("faltas") or 0) + int(e.get("dias_incompletos") or 0)),
                -int(e.get("total_validas") or 0),
                str(e.get("codigo_empleado") or "")
            )
        )
        shown_emps = sorted_emps[:15]
        emp_rows_html = ""
        for idx, emp in enumerate(shown_emps):
            bg = "#FFFFFF" if idx % 2 == 0 else "#FAFAFA"
            estatus = str(emp.get("estatus") or "SIN REGISTROS")
            est_up = estatus.upper()
            ret_val = int(emp.get("retardos") or 0)
            if "RETARDO" in est_up or ret_val > 0:
                pill_bg, pill_fg = "#FFF1F2", "#E11D48"
            elif "PUNTUAL" in est_up:
                pill_bg, pill_fg = "#ECFDF5", "#047857"
            elif "SIN REGISTROS" in est_up:
                pill_bg, pill_fg = "#F4F4F5", "#A1A1AA"
            else:
                pill_bg, pill_fg = "#F4F4F5", "#3F3F46"

            area_sub = esc(emp.get("area_nombre") or "General")
            suc_sub = emp.get("sucursal_base_nombre") or ""
            area_cell = f"{area_sub}<div style='font-size: 10px; color: #A1A1AA;'>{esc(suc_sub)}</div>" if suc_sub else area_sub

            emp_rows_html += f"""
            <tr style="background-color: {bg};">
                <td style="padding: 10px 14px; font-size: 12px; border-bottom: 1px solid #F4F4F5;">
                    <div style="font-weight: 700; color: #18181B;">{esc(emp.get("nombre", ""))}</div>
                    <div style="font-size: 10px; color: #A1A1AA; font-family: {mono};">#{esc(emp.get("codigo_empleado", ""))}</div>
                </td>
                <td style="padding: 10px 12px; font-size: 11px; color: #52525B; border-bottom: 1px solid #F4F4F5;">{area_cell}</td>
                <td style="padding: 10px 10px; font-size: 12px; font-weight: 600; color: #18181B; font-family: {mono}; text-align: center; border-bottom: 1px solid #F4F4F5;">{int(emp.get("dias_asistidos") or 0)}</td>
                <td style="padding: 10px 10px; font-size: 12px; font-weight: 600; color: #3F3F46; font-family: {mono}; text-align: center; border-bottom: 1px solid #F4F4F5;">{esc(emp.get("horas_trabajadas", 0))}h</td>
                <td style="padding: 10px 10px; font-size: 12px; font-weight: 700; color: {'#E11D48' if ret_val > 0 else '#A1A1AA'}; font-family: {mono}; text-align: center; border-bottom: 1px solid #F4F4F5;">{ret_val}</td>
                <td style="padding: 10px 14px; text-align: right; border-bottom: 1px solid #F4F4F5;">
                    <span style="display: inline-block; background-color: {pill_bg}; color: {pill_fg}; font-size: 10px; font-weight: 700; padding: 3px 9px; border-radius: 999px; white-space: nowrap;">{esc(estatus)}</span>
                </td>
            </tr>
            """

        csv_note = ""
        if len(sorted_emps) > 15 or has_csv_attachment:
            csv_note = (
                f'<p style="font-size: 11px; color: #A1A1AA; margin: 10px 0 0 0; padding: 0 4px;">'
                f'Mostrando {len(shown_emps)} de {len(sorted_emps)} colaboradores (priorizando incidencias).'
                f'{" El detalle completo se incluye en el archivo CSV adjunto." if has_csv_attachment else ""}'
                f'</p>'
            )

        employees_section = f"""
        <div style="background-color: #FFFFFF; border: 1px solid #E4E4E7; border-radius: 20px; overflow: hidden;">
            <div style="padding: 14px 20px; border-bottom: 1px solid #F4F4F5;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    <tr>
                        <td style="vertical-align: middle;">
                            <span style="font-size: 14px; font-weight: 700; color: #18181B;">Colaboradores e Incidencias</span>
                        </td>
                        <td style="text-align: right; vertical-align: middle;">
                            <span style="display: inline-block; font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background-color: #F4F4F5; color: #52525B; font-family: {mono};">Top {len(shown_emps)}</span>
                        </td>
                    </tr>
                </table>
            </div>
            <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse: collapse;">
                <thead>
                    <tr>
                        <th style="background-color: #FAFAFA; color: #A1A1AA; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; padding: 10px 14px; text-align: left; border-bottom: 1px solid #E4E4E7;">Colaborador</th>
                        <th style="background-color: #FAFAFA; color: #A1A1AA; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; padding: 10px 12px; text-align: left; border-bottom: 1px solid #E4E4E7;">Área / Sucursal</th>
                        <th style="background-color: #FAFAFA; color: #A1A1AA; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; padding: 10px 10px; text-align: center; border-bottom: 1px solid #E4E4E7;">Días</th>
                        <th style="background-color: #FAFAFA; color: #A1A1AA; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; padding: 10px 10px; text-align: center; border-bottom: 1px solid #E4E4E7;">Horas</th>
                        <th style="background-color: #FAFAFA; color: #A1A1AA; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; padding: 10px 10px; text-align: center; border-bottom: 1px solid #E4E4E7;">Retardos</th>
                        <th style="background-color: #FAFAFA; color: #A1A1AA; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; padding: 10px 14px; text-align: right; border-bottom: 1px solid #E4E4E7;">Estatus</th>
                    </tr>
                </thead>
                <tbody>
                    {emp_rows_html}
                </tbody>
            </table>
        </div>
        {csv_note}
        """

    return f"""
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <title>Reporte de Asistencia — {period_esc}</title>
    </head>
    <body style="margin: 0; padding: 34px 14px; background-color: #ECEEF2; font-family: 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #18181B;">
        <img src="cid:access-logo-extended" width="136" height="28" alt="Access" style="display: block; margin: 0 auto 22px auto; border: 0;" />
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 820px; margin: 0 auto; background-color: #F9FAFB; border-radius: 28px; border: 1px solid #E4E4E7; overflow: hidden;">
            <!-- HEADER ESTILO TARJETA LOGIN -->
            <tr>
                <td align="center" style="padding: 32px 24px 22px 24px; background-color: #FFFFFF; border-bottom: 1px solid #E4E4E7; text-align: center;">
                    <table role="presentation" cellspacing="0" cellpadding="0" style="margin: 0 auto;">
                        <tr>
                            <td align="center" valign="middle" style="text-align: center; vertical-align: middle;"><img src="cid:email-icon-chart" width="24" height="24" alt="" style="display: block; margin: 0 auto; border: 0;" /></td>
                        </tr>
                    </table>
                    <h1 style="margin: 14px 0 0 0; font-size: 19px; font-weight: 800; color: #18181B; letter-spacing: -0.3px;">Resumen de Inicio</h1>
                    <p style="margin: 6px 0 0 0; font-size: 12px; color: #71717A;">{comp_esc} · {branch_esc} · {range_esc}</p>
                </td>
            </tr>

            <!-- CONTENIDO -->
            <tr>
                <td style="padding: 20px 20px;">
                    {kpis_html}
                    {notes_section}
                    {branch_section}
                    {daily_section}
                    {employees_section}
                </td>
            </tr>

            <!-- FOOTER -->
            <tr>
                <td style="padding: 16px 24px; background-color: #FFFFFF; border-top: 1px solid #E4E4E7; text-align: center; font-size: 11px; color: #A1A1AA;">
                    <strong style="color: #71717A;">ACCESS</strong> by <strong style="color: #71717A;">quodo</strong>
                </td>
            </tr>
        </table>
    </body>
    </html>
    """


def generate_registration_verification_code_html(
    user_name: str,
    user_email: str,
    code: str,
    expires_minutes: int = 10
) -> str:
    """Código de 6 dígitos para verificar el correo tras el registro."""
    body = (
        _email_otp_boxes(code)
        + f'<p style="margin: 18px 0 0 0; font-size: 11px; color: #A1A1AA; text-align: center;">Válido por {int(expires_minutes)} min &middot; Si no lo solicitaste, ignora este correo.</p>'
    )
    return _email_card(
        title="Verifica tu correo",
        subtitle="Usa este código para confirmar tu cuenta.",
        body_html=body,
        icon="mail",
        preheader=f"Tu código de verificación es {code}",
        page_title="Verifica tu correo — ACCESS",
    )


def generate_password_reset_code_html(
    user_name: str,
    user_email: str,
    code: str,
    expires_minutes: int = 10
) -> str:
    """Código de 6 dígitos para restablecer la contraseña."""
    body = (
        _email_otp_boxes(code)
        + f'<p style="margin: 18px 0 0 0; font-size: 11px; color: #A1A1AA; text-align: center;">Válido por {int(expires_minutes)} min &middot; Si no lo solicitaste, ignora este correo.</p>'
    )
    return _email_card(
        title="Recupera tu contraseña",
        subtitle="Ingresa este código para cambiar tu contraseña.",
        body_html=body,
        icon="key",
        preheader=f"Tu código para restablecer la contraseña es {code}",
        page_title="Recuperación de contraseña — ACCESS",
    )


def generate_registration_pending_admin_html(
    applicant_name: str,
    applicant_email: str,
    company_name: str,
    requested_at: str,
    admin_panel_url: str = ""
) -> str:
    """Aviso al administrador: nueva solicitud de registro pendiente de autorización."""
    body = (
        _email_fields_block([
            ("Nombre", applicant_name or "Sin especificar"),
            ("Correo", applicant_email),
            ("Empresa", company_name or "Sin especificar"),
            ("Fecha", requested_at),
        ])
        + _email_button("Revisar en Consola Admin", admin_panel_url)
    )
    return _email_card(
        title="Nueva solicitud de registro",
        subtitle="Requiere tu autorización para habilitar el acceso.",
        body_html=body,
        icon="user-plus",
        preheader=f"{applicant_name} solicitó acceso a ACCESS.",
        page_title="Nueva solicitud de acceso — ACCESS",
    )


def generate_account_approved_html(
    user_name: str,
    user_email: str,
    plan: str,
    fecha_vencimiento: str,
    login_url: str = ""
) -> str:
    """Aviso al usuario: su cuenta fue aprobada."""
    body = (
        _email_fields_block([
            ("Correo", user_email),
            ("Plan", plan or "MENSUAL"),
            ("Vigencia", fecha_vencimiento or "N/A"),
        ])
        + _email_button("Iniciar sesión", login_url)
    )
    return _email_card(
        title="Tu cuenta fue aprobada",
        subtitle=f"Hola {_esc(user_name or 'Usuario')}, ya puedes iniciar sesión en ACCESS.",
        body_html=body,
        icon="check",
        preheader="Tu acceso a ACCESS fue autorizado.",
        page_title="Acceso autorizado — ACCESS",
    )


def generate_clock_security_code_html(
    admin_name: str,
    company_name: str,
    clock_name: str,
    action_label: str,
    records_count: int,
    code: str,
    expires_minutes: int = 10
) -> str:
    """Código de 6 dígitos enviado exclusivamente al administrador de la empresa para autorizar limpieza o eliminación de reloj."""
    body = (
        _email_fields_block([
            ("Empresa", company_name or "Sin especificar"),
            ("Reloj", clock_name or "Sin especificar"),
            ("Acción solicitada", action_label),
            ("Registros afectados", f"{int(records_count)} checadas"),
        ])
        + '<div style="height: 16px;"></div>'
        + _email_otp_boxes(code)
        + f'<p style="margin: 18px 0 0 0; font-size: 11px; color: #A1A1AA; text-align: center;">Válido por {int(expires_minutes)} min &middot; Solo el administrador ({_esc(admin_name or "OWNER")}) puede confirmar esta operación.</p>'
    )
    return _email_card(
        title="Código de seguridad",
        subtitle="Autoriza la eliminación o reinicio de historial del reloj.",
        body_html=body,
        icon="key",
        preheader=f"Código de autorización {code} para {clock_name}",
        page_title="Código de seguridad — ACCESS",
    )
