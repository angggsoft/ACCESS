"""
Pruebas de Integración: Registro con Aprobación Admin + Recuperación de Contraseña (OTP 6 dígitos)
"""
import re
import secrets
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from fastapi.testclient import TestClient
import main
import core.database as db
import core.mailer as mailer

client = TestClient(main.app)


def run_tests():
    suffix = secrets.token_hex(4)
    test_email_1 = f"nuevo.rh.{suffix}@example.com"
    test_email_2 = f"rechazo.rh.{suffix}@example.com"
    temp_admin_id = None
    created_tokens = []
    sent_emails = []

    orig_send = mailer.send_email_message
    orig_get_sys_cfg = db.get_system_email_config
    orig_get_admin_email = db.get_admin_notification_email

    def fake_send_email_message(to_email, subject, html_content, text_content=None, **kwargs):
        sent_emails.append({
            "to": to_email,
            "subject": subject,
            "html": html_content,
            "text": text_content or ""
        })
        return {"ok": True, "message": f"Mock sent to {to_email}"}

    def fake_sys_cfg(mask_password=False):
        return {
            "smtp_host": "smtp.gmail.com",
            "smtp_port": 587,
            "smtp_user": "system@access.local",
            "smtp_password": "••••••••" if mask_password else "app-password-secret",
            "smtp_password_masked": "••••••••",
            "has_password": True,
            "smtp_security": "STARTTLS",
            "remitente_nombre": "ACCESS",
            "remitente_email": "system@access.local",
            "destinatario_default": "owner.admin@access.local",
            "is_configured": True
        }

    mailer.send_email_message = fake_send_email_message
    db.get_system_email_config = fake_sys_cfg
    db.get_admin_notification_email = lambda: "owner.admin@access.local"

    try:
        # Ensure we have an ADMIN_SAAS session header
        conn = db.get_conn()
        admin_row = conn.execute(
            "SELECT id, username FROM usuarios_sistema WHERE rol_sistema = 'ADMIN_SAAS' AND activo = 1 LIMIT 1"
        ).fetchone()
        if not admin_row:
            cur = conn.cursor()
            cur.execute("""
                INSERT INTO usuarios_sistema (username, email, password_hash, nombre, rol, rol_sistema, activo, estado_aprobacion)
                VALUES (?, ?, ?, 'Admin Test', 'Admin', 'ADMIN_SAAS', 1, 'APROBADO')
            """, (f"admin_tmp_{suffix}", f"admin_tmp_{suffix}@example.com", db.hash_password("admin123")))
            temp_admin_id = cur.lastrowid
            conn.commit()
            admin_id, admin_username = temp_admin_id, f"admin_tmp_{suffix}"
        else:
            admin_id, admin_username = admin_row["id"], admin_row["username"]
        conn.close()

        admin_tok = db.create_user_session(admin_id, admin_username, duration_hours=1)
        created_tokens.append(admin_tok)
        h_admin = {"Authorization": f"Bearer {admin_tok}"}

        # 1. Self-registration sends 6-digit verification code to applicant (admin not notified yet)
        r_reg = client.post("/api/auth/register", json={
            "nombre": "Laura Prueba",
            "email": test_email_1,
            "empresa": "Industrias Quodo SA",
            "password": "ClaveInicial123"
        })
        assert r_reg.status_code == 200, r_reg.text
        assert r_reg.json()["status"] == "success"
        assert r_reg.json()["requires_verification"] is True
        assert len(sent_emails) == 1
        assert sent_emails[0]["to"] == test_email_1
        m_reg = re.search(r"\b(\d{6})\b", sent_emails[0]["text"])
        assert m_reg, f"6-digit verification code not found: {sent_emails[0]['text']}"
        reg_otp = m_reg.group(1)

        # Unverified user cannot log in (403)
        r_login_unver = client.post("/api/auth/login", json={
            "email": test_email_1,
            "password": "ClaveInicial123"
        })
        assert r_login_unver.status_code == 403, r_login_unver.text

        # Wrong verification code fails (400)
        wrong_reg_otp = "000000" if reg_otp != "000000" else "999999"
        r_bad_reg_ver = client.post("/api/auth/register/verify", json={
            "email": test_email_1,
            "code": wrong_reg_otp
        })
        assert r_bad_reg_ver.status_code == 400

        # Valid verification code marks email verified & notifies admin
        sent_emails.clear()
        r_good_reg_ver = client.post("/api/auth/register/verify", json={
            "email": test_email_1,
            "code": reg_otp
        })
        assert r_good_reg_ver.status_code == 200, r_good_reg_ver.text
        assert r_good_reg_ver.json()["admin_notified"] is True
        assert any(e["to"] == "owner.admin@access.local" and "Laura Prueba" in e["html"] for e in sent_emails), "Admin notification email not sent"
        print("1. Registro con verificación 6 dígitos y notificación al administrador OK")

        # 2. Duplicate registration after verification returns 409
        r_dup = client.post("/api/auth/register", json={
            "nombre": "Laura Prueba",
            "email": test_email_1,
            "empresa": "Industrias Quodo SA",
            "password": "ClaveInicial123"
        })
        assert r_dup.status_code == 409, r_dup.text
        print("2. Registro duplicado rechazado con 409 OK")

        # 3. Pending user cannot log in (403)
        r_login_pending = client.post("/api/auth/login", json={
            "email": test_email_1,
            "password": "ClaveInicial123"
        })
        assert r_login_pending.status_code == 403, r_login_pending.text
        assert "pendiente" in r_login_pending.json()["detail"].lower()
        print("3. Login bloqueado (403) mientras está pendiente OK")

        # 4. Admin lists users -> sees pending user & KPI
        r_list = client.get("/api/admin/users", headers=h_admin)
        assert r_list.status_code == 200, r_list.text
        data_list = r_list.json()
        assert data_list["kpis"]["pendientes_aprobacion"] >= 1
        pending_user = next((u for u in data_list["users"] if u["email"] == test_email_1), None)
        assert pending_user is not None
        assert pending_user["estado_aprobacion"] == "PENDIENTE"
        assert pending_user["empresa_solicitada"] == "Industrias Quodo SA"
        user_1_id = pending_user["id"]
        print("4. Consola Admin muestra solicitud pendiente y KPI OK")

        # 5. Admin approves user -> sends welcome email -> user can log in
        sent_emails.clear()
        r_approve = client.post(
            f"/api/admin/users/{user_1_id}/approve",
            json={"plan": "MENSUAL", "dias_vigencia": 30, "max_relojes": 2, "max_empresas": 3},
            headers=h_admin
        )
        assert r_approve.status_code == 200, r_approve.text
        assert r_approve.json()["email_sent"] is True
        assert any(e["to"] == test_email_1 and "aprobada" in e["subject"].lower() for e in sent_emails)

        r_login_ok = client.post("/api/auth/login", json={
            "email": test_email_1,
            "password": "ClaveInicial123"
        })
        assert r_login_ok.status_code == 200, r_login_ok.text
        rh_tok = r_login_ok.json()["token"]
        created_tokens.append(rh_tok)
        h_rh = {"Authorization": f"Bearer {rh_tok}"}
        print("5. Aprobación Admin, notificación al usuario y login exitoso OK")

        # 6. Admin email config endpoints protected from CLIENTE_RH (403) and accessible by ADMIN_SAAS (200)
        r_rh_smtp = client.get("/api/admin/email/config", headers=h_rh)
        assert r_rh_smtp.status_code == 403
        client.cookies.clear()
        r_adm_smtp = client.get("/api/admin/email/config", headers=h_admin)
        assert r_adm_smtp.status_code == 200, f"Expected 200, got {r_adm_smtp.status_code}: {r_adm_smtp.text}"
        print("6. Endpoints /api/admin/email/config protegidos por rol ADMIN_SAAS OK")

        # 7. Forgot password 6-digit OTP flow
        sent_emails.clear()
        r_req = client.post("/api/auth/forgot-password/request", json={"identifier": test_email_1})
        assert r_req.status_code == 200, r_req.text
        assert "@" in r_req.json()["masked_email"]
        assert len(sent_emails) == 1
        m = re.search(r"\b(\d{6})\b", sent_emails[0]["text"])
        assert m, f"6-digit code not found in email text: {sent_emails[0]['text']}"
        otp_code = m.group(1)

        # Wrong code fails
        wrong_code = "000000" if otp_code != "000000" else "999999"
        r_bad_ver = client.post("/api/auth/forgot-password/verify", json={
            "identifier": test_email_1,
            "code": wrong_code
        })
        assert r_bad_ver.status_code == 400

        # Correct code verifies
        r_good_ver = client.post("/api/auth/forgot-password/verify", json={
            "identifier": test_email_1,
            "code": otp_code
        })
        assert r_good_ver.status_code == 200, r_good_ver.text
        assert r_good_ver.json()["valid"] is True

        # Reset password
        r_reset = client.post("/api/auth/forgot-password/reset", json={
            "identifier": test_email_1,
            "code": otp_code,
            "new_password": "NuevaPassword456"
        })
        assert r_reset.status_code == 200, r_reset.text

        # Code cannot be reused
        r_reuse = client.post("/api/auth/forgot-password/reset", json={
            "identifier": test_email_1,
            "code": otp_code,
            "new_password": "OtraPassword789"
        })
        assert r_reuse.status_code == 400

        # Old password fails, new password succeeds
        r_old_login = client.post("/api/auth/login", json={"email": test_email_1, "password": "ClaveInicial123"})
        assert r_old_login.status_code == 401
        r_new_login = client.post("/api/auth/login", json={"email": test_email_1, "password": "NuevaPassword456"})
        assert r_new_login.status_code == 200, r_new_login.text
        created_tokens.append(r_new_login.json()["token"])
        print("7. Recuperación con código OTP de 6 dígitos y actualización de contraseña OK")

        # 8. Reject pending registration
        r_reg2 = client.post("/api/auth/register", json={
            "nombre": "Usuario Rechazado",
            "email": test_email_2,
            "empresa": "Empresa X",
            "password": "Password123"
        })
        assert r_reg2.status_code == 200, r_reg2.text
        client.cookies.clear()
        r_list2 = client.get("/api/admin/users", headers=h_admin)
        assert r_list2.status_code == 200, r_list2.text
        u2 = next((u for u in r_list2.json()["users"] if u["email"] == test_email_2), None)
        assert u2 is not None
        r_rej = client.post(f"/api/admin/users/{u2['id']}/reject", json={"motivo": "Prueba rechazo"}, headers=h_admin)
        assert r_rej.status_code == 200, r_rej.text
        r_login_rej = client.post("/api/auth/login", json={"email": test_email_2, "password": "Password123"})
        assert r_login_rej.status_code == 403
        print("8. Rechazo de solicitud y bloqueo de acceso (403) OK")

        print("\nALL AUTH REGISTRATION & RESET TESTS PASSED!")
    finally:
        mailer.send_email_message = orig_send
        db.get_system_email_config = orig_get_sys_cfg
        db.get_admin_notification_email = orig_get_admin_email

        conn = db.get_conn()
        cur = conn.cursor()
        for tok in created_tokens:
            cur.execute("DELETE FROM sesiones_usuario WHERE token = ?", (tok,))
        for em in (test_email_1, test_email_2):
            row = cur.execute("SELECT id FROM usuarios_sistema WHERE email = ?", (em,)).fetchone()
            if row:
                uid = row["id"]
                cur.execute("DELETE FROM password_reset_codes WHERE user_id = ?", (uid,))
                cur.execute("DELETE FROM sesiones_usuario WHERE user_id = ?", (uid,))
                cur.execute("DELETE FROM suscripciones WHERE user_id = ?", (uid,))
                cur.execute("DELETE FROM empresa_usuarios WHERE user_id = ?", (uid,))
                cur.execute("DELETE FROM usuarios_sistema WHERE id = ?", (uid,))
        if temp_admin_id:
            cur.execute("DELETE FROM usuarios_sistema WHERE id = ?", (temp_admin_id,))
        conn.commit()
        conn.close()


if __name__ == "__main__":
    run_tests()
