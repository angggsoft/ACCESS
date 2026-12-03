"""
Pruebas unitarias de seguridad (Punto A), modo PostgreSQL exclusivo en la nube,
hora exclusiva de México y ocultamiento de etiquetas 'en línea' de relojes.
"""
import hashlib
import secrets
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from fastapi.testclient import TestClient

import config
import core.database as db
import core.mailer as mailer
import main
from routers import common


def test_postgres_only_enforcement():
    orig_url = config.DATABASE_URL
    try:
        config.DATABASE_URL = ""
        try:
            db.get_conn()
            raise AssertionError("Se esperaba RuntimeError sin DATABASE_URL PostgreSQL")
        except RuntimeError as exc:
            assert "PostgreSQL" in str(exc)

        config.DATABASE_URL = "sqlite:///access.db"
        try:
            db.get_conn()
            raise AssertionError("Se esperaba RuntimeError con URL no-PostgreSQL")
        except RuntimeError as exc:
            assert "PostgreSQL" in str(exc)
    finally:
        config.DATABASE_URL = orig_url


def test_pbkdf2_and_legacy_hash_support():
    h = db.hash_password("mi_clave_123")
    assert h.startswith("pbkdf2_sha256$260000$"), f"Unexpected hash format: {h}"
    assert db.verify_password("mi_clave_123", h) is True
    assert db.verify_password("otra_clave", h) is False
    assert db.is_legacy_password_hash(h) is False

    salt = "legacysalt123"
    legacy_digest = hashlib.sha256(f"{salt}:secret123".encode("utf-8")).hexdigest()
    legacy_hash = f"{salt}:{legacy_digest}"
    assert db.is_legacy_password_hash(legacy_hash) is True
    assert db.verify_password("secret123", legacy_hash) is True
    assert db.verify_password("wrong", legacy_hash) is False


def test_http_security_guards_and_rate_limiting():
    orig_get_session = db.get_user_from_session
    orig_verify_pwd = db.verify_user_password
    orig_update_acc = db.update_user_own_account
    orig_update_settings = db.update_settings
    orig_auth_detailed = db.authenticate_user_detailed
    orig_init_db = db.init_db

    fake_user = {
        "id": 99,
        "username": "rh.test",
        "email": "rh.test@quodo.mx",
        "name": "RH Test",
        "role": "Recursos Humanos",
        "role_type": "CLIENTE_RH",
        "subscription": {"is_active": True, "estado": "ACTIVA"},
    }
    captured_settings = []

    try:
        db.init_db = lambda: None
        db.get_user_from_session = lambda tok: fake_user if tok == "valid-session-tok" else None
        db.verify_user_password = lambda uid, pwd: uid == 99 and pwd == "claveActual1"
        db.update_settings = lambda data, user_id=None: captured_settings.append((user_id, dict(data)))
        db.update_user_own_account = lambda uid, payload: {
            "ok": True,
            "user": {
                **fake_user,
                "email": (payload.get("email") or payload.get("operator_email") or fake_user["email"]).strip().lower(),
                "username": (payload.get("username") or fake_user["username"]).strip().lower(),
            },
        }
        db.authenticate_user_detailed = lambda ident, pwd: {"ok": False, "reason": "invalid_credentials"}

        common.reset_rate_limits()
        client = TestClient(main.app)
        headers = {"Authorization": "Bearer valid-session-tok"}

        # 1. /captures estático ya no existe (404) y /api/captures/{file} requiere sesión (401)
        assert client.get("/captures/cualquier_foto.jpg").status_code == 404
        assert client.get("/api/captures/cualquier_foto.jpg").status_code == 401
        assert client.get("/api/captures/../secret.txt", headers=headers).status_code in (400, 404)

        # 2. Webhooks Hikvision sin token devuelven 401
        assert client.post("/api/v1/webhooks/hikvision", data="x").status_code == 401
        assert client.post("/ISAPI/Event/notification/alertStream", data="x").status_code == 401

        # 3. POST /api/settings exige current_password para contraseña, correo o username
        r1 = client.post("/api/settings", json={"new_password": "nuevaClave99"}, headers=headers)
        assert r1.status_code == 400, r1.text

        r2 = client.post(
            "/api/settings",
            json={"operator_email": "otro@quodo.mx", "current_password": "incorrecta"},
            headers=headers,
        )
        assert r2.status_code == 400, r2.text

        r3 = client.put("/api/auth/me", json={"username": "rh.nuevo"}, headers=headers)
        assert r3.status_code == 400, r3.text

        r4 = client.post(
            "/api/settings",
            json={
                "operator_email": "rh.nuevo@quodo.mx",
                "username": "rh.nuevo",
                "current_password": "claveActual1",
                "new_password": "nuevaClave99",
                "debounce_seconds": "180",
            },
            headers=headers,
        )
        assert r4.status_code == 200, r4.text
        assert r4.json()["user"]["email"] == "rh.nuevo@quodo.mx"
        assert r4.json()["user"]["username"] == "rh.nuevo"
        assert captured_settings and "current_password" not in captured_settings[-1][1]

        # 4. Rate limiting en /api/auth/login (límite 10)
        common.reset_rate_limits()
        for _ in range(10):
            r_bad = client.post("/api/auth/login", json={"email": "x@quodo.mx", "password": "bad"})
            assert r_bad.status_code == 401
        r_lim = client.post("/api/auth/login", json={"email": "x@quodo.mx", "password": "bad"})
        assert r_lim.status_code == 429
        assert "Retry-After" in r_lim.headers
    finally:
        db.init_db = orig_init_db
        db.get_user_from_session = orig_get_session
        db.verify_user_password = orig_verify_pwd
        db.update_user_own_account = orig_update_acc
        db.update_settings = orig_update_settings
        db.authenticate_user_detailed = orig_auth_detailed
        common.reset_rate_limits()


def test_mexico_tz_and_no_online_labels():
    now_mx = db.now_mexico()
    assert now_mx.tzinfo is not None
    assert str(now_mx.tzinfo) == "America/Mexico_City"
    assert db.today_mexico() == now_mx.date()

    kpis = {
        "valid_checkins": 10,
        "total_checkins": 11,
        "present_employees": 5,
        "total_employees": 6,
        "coverage_pct": 83.3,
        "total_retardos": 0,
        "total_incompletos": 0,
        "total_faltas": 0,
        "total_horas": 40.0,
        "relojes_online": 2,
        "relojes_total": 3,
    }
    by_branch = [
        {"nombre": "Matriz", "valid_checkins": 10, "present_employees": 5, "employees_count": 6, "devices_total": 3, "devices_online": 2},
        {"nombre": "Sur", "valid_checkins": 0, "present_employees": 0, "employees_count": 0, "devices_total": 1, "devices_online": 0},
    ]
    txt = mailer.generate_dashboard_summary_email_text(
        company_name="Quodo",
        branch_scope_label="Todas",
        period_label="7 días",
        date_range_label="2026-11-27 al 2026-12-03",
        kpis=kpis,
        by_branch=by_branch,
        employee_rows=[],
    )
    html = mailer.generate_dashboard_summary_email_html(
        company_name="Quodo",
        branch_scope_label="Todas",
        period_label="7 días",
        date_range_label="2026-11-27 al 2026-12-03",
        kpis=kpis,
        by_branch=by_branch,
        daily_series=[],
        employee_rows=[],
    )
    assert "en línea" not in txt.lower()
    assert "en línea" not in html.lower()
    assert "Relojes registrados: 3" in txt
    assert "registrados · 40.0h trabajadas" in html


if __name__ == "__main__":
    test_postgres_only_enforcement()
    test_pbkdf2_and_legacy_hash_support()
    test_http_security_guards_and_rate_limiting()
    test_mexico_tz_and_no_online_labels()
    print("test_security_and_mexico_tz: ALL PASSED")
