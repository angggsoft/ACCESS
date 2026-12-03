import datetime
import sys
import tempfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from fastapi.testclient import TestClient

import core.database as db
import core.mailer as mailer
import main


def test_template_rendering():
    kpis = {
        "valid_checkins": 42,
        "total_checkins": 46,
        "present_employees": 8,
        "total_employees": 10,
        "coverage_pct": 80.0,
        "total_retardos": 2,
        "total_faltas": 1,
        "total_incompletos": 1,
        "total_horas": 64.5,
        "relojes_online": 2,
        "relojes_total": 3,
    }
    by_branch = [
        {
            "nombre": "Sucursal Centro",
            "valid_checkins": 30,
            "present_employees": 6,
            "employees_count": 7,
            "devices_online": 2,
            "devices_total": 2,
        },
        {
            "nombre": "Sucursal Norte",
            "valid_checkins": 12,
            "present_employees": 2,
            "employees_count": 3,
            "devices_online": 0,
            "devices_total": 1,
        },
    ]
    daily_series = [
        {"day": "2026-11-18", "count": 0},
        {"day": "2026-11-19", "count": 15},
        {"day": "2026-11-20", "count": 27},
    ]
    employee_rows = [
        {
            "codigo_empleado": "102",
            "nombre": "Ana Sin Registros",
            "area_nombre": "Ventas",
            "sucursal_base_nombre": "Sucursal Norte",
            "dias_asistidos": 0,
            "horas_trabajadas": 0,
            "retardos": 0,
            "faltas": 0,
            "dias_incompletos": 0,
            "total_validas": 0,
            "estatus": "SIN REGISTROS",
        },
        {
            "codigo_empleado": "101",
            "nombre": "Carlos <script>alert('xss')</script> Pérez",
            "area_nombre": "Operaciones",
            "sucursal_base_nombre": "Sucursal Centro",
            "dias_asistidos": 5,
            "horas_trabajadas": 38.5,
            "retardos": 2,
            "faltas": 0,
            "dias_incompletos": 1,
            "total_validas": 10,
            "estatus": "CON RETARDO",
        },
    ]

    unsafe_note = '<img src=x onerror=alert(1)> Revisión quincenal & cierre'
    html_out = mailer.generate_dashboard_summary_email_html(
        company_name="Quodo Demo <SA>",
        branch_scope_label="Todas las sucursales",
        period_label="Últimos 14 días",
        date_range_label="2026-11-07 al 2026-11-20",
        kpis=kpis,
        by_branch=by_branch,
        daily_series=daily_series,
        employee_rows=employee_rows,
        notes=unsafe_note,
        has_csv_attachment=True,
    )

    assert "cid:access-logo-extended" in html_out
    assert "Por sucursal" in html_out
    assert "Sucursal Centro" in html_out
    assert "Sucursal Norte" in html_out
    assert "Tráfico de asistencia" in html_out
    assert "42" in html_out
    assert "8" in html_out
    assert "64.5h" in html_out
    assert "registrados · 64.5h trabajadas" in html_out
    assert "en línea" not in html_out.lower()
    assert "<script>" not in html_out
    assert "&lt;script&gt;alert" in html_out
    assert "<img src=x" not in html_out
    assert "&lt;img src=x" in html_out
    assert html_out.index("#101") < html_out.index("#102")

    text_out = mailer.generate_dashboard_summary_email_text(
        company_name="Quodo Demo",
        branch_scope_label="Todas las sucursales",
        period_label="Últimos 14 días",
        date_range_label="2026-11-07 al 2026-11-20",
        kpis=kpis,
        by_branch=by_branch,
        employee_rows=employee_rows,
        notes="Revisar cierre",
    )
    assert "Checadas válidas: 42 (de 46 eventos)" in text_out
    assert "DESGLOSE POR SUCURSAL:" in text_out
    assert "Sucursal Centro" in text_out
    assert "#101" in text_out


def test_endpoint_send_period_report():
    orig_db_file = db.DB_FILE
    orig_send = mailer.send_email_message
    captured_calls = []

    def fake_send_email_message(**kwargs):
        captured_calls.append(kwargs)
        return {"ok": True}

    with tempfile.TemporaryDirectory() as tmpdir:
        try:
            db.DB_FILE = Path(tmpdir) / "test_period_email.db"
            db.init_db()

            client = TestClient(main.app)
            login_res = client.post(
                "/api/auth/login",
                json={"username": "rh.demo", "password": "quodo123"},
            )
            assert login_res.status_code == 200, login_res.text
            headers = {"Authorization": f"Bearer {login_res.json()['token']}"}

            # Crear empresa con dos sucursales, dos relojes y checadas de prueba
            r_comp = client.post(
                "/api/companies",
                json={"nombre": "Quodo Periodo Test", "sucursal_inicial": "Sucursal Matriz"},
                headers=headers,
            )
            assert r_comp.status_code == 200, r_comp.text
            emp_id = r_comp.json()["company"]["empresa_id"]
            suc1_id = r_comp.json()["company"]["sucursal_id"]

            r_br2 = client.post(
                "/api/branches",
                json={"empresa_id": emp_id, "nombre": "Sucursal Norte"},
                headers=headers,
            )
            assert r_br2.status_code == 200, r_br2.text
            suc2_id = r_br2.json()["branch"]["id"]

            r_clk1 = client.post(
                "/api/devices",
                json={"empresa_id": emp_id, "sucursal_id": suc1_id, "nombre": "Reloj Matriz", "marca": "HIKVISION"},
                headers=headers,
            )
            assert r_clk1.status_code == 200, r_clk1.text
            clk1_id = r_clk1.json()["id"]

            r_clk2 = client.post(
                "/api/devices",
                json={"empresa_id": emp_id, "sucursal_id": suc2_id, "nombre": "Reloj Norte", "marca": "ZKTECO", "serie": "ZK-P-02"},
                headers=headers,
            )
            assert r_clk2.status_code == 200, r_clk2.text
            clk2_id = r_clk2.json()["id"]

            today = datetime.date.today()
            yesterday = today - datetime.timedelta(days=1)
            db.record_checkin(
                None, "101", "Laura Matriz", "AccessControllerEvent", 75,
                f"{today.strftime('%Y-%m-%d')}T08:55:00-06:00", "Reloj Matriz",
                empresa_id=emp_id, sucursal_id=suc1_id, reloj_id=clk1_id,
            )
            db.record_checkin(
                None, "202", "Pedro Norte", "ZKTecoADMS", 38,
                f"{yesterday.strftime('%Y-%m-%d')}T09:15:00-06:00", "Reloj Norte",
                empresa_id=emp_id, sucursal_id=suc2_id, reloj_id=clk2_id,
            )

            # Sin SMTP configurado debe devolver HTTP 400
            unconf_res = client.post(
                "/api/dashboard/send-period-report",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": 0,
                    "period": "14d",
                    "to_email": "destino@empresa.com",
                },
                headers=headers,
            )
            assert unconf_res.status_code == 400, unconf_res.text

            # Configurar SMTP y destinatario por defecto
            cfg_res = client.post(
                "/api/email/config",
                json={
                    "smtp_host": "smtp.example.com",
                    "smtp_port": 587,
                    "smtp_user": "reportes@quodo.mx",
                    "smtp_password": "smtp-secret-password",
                    "smtp_security": "STARTTLS",
                    "remitente_nombre": "ACCESS Notificaciones",
                    "remitente_email": "reportes@quodo.mx",
                    "destinatario_default": "direccion@quodo.mx",
                },
                headers=headers,
            )
            assert cfg_res.status_code == 200, cfg_res.text

            mailer.send_email_message = fake_send_email_message
            today_compact = today.strftime("%Y%m%d")

            expected_periods = [
                ("hoy", "Hoy"),
                ("7d", "Últimos 7 días"),
                ("14d", "Últimos 14 días"),
                ("30d", "Últimos 30 días"),
                ("mes", "Este mes"),
                ("all", "Todo el historial"),
            ]
            for period_key, expected_label in expected_periods:
                captured_calls.clear()
                res = client.post(
                    "/api/dashboard/send-period-report",
                    json={
                        "empresa_id": emp_id,
                        "sucursal_id": 0,
                        "period": period_key,
                        "to_email": "",  # Debe tomar destinatario_default
                        "notes": "<b>Nota ejecutiva</b> de prueba",
                        "attach_csv": True,
                    },
                    headers=headers,
                )
                assert res.status_code == 200, f"Period {period_key} failed: {res.text}"
                body = res.json()
                assert body["status"] == "success"
                assert expected_label in body["message"]
                assert "direccion@quodo.mx" in body["message"]

                assert len(captured_calls) == 1
                call = captured_calls[0]
                assert call["to_email"] == "direccion@quodo.mx"
                assert expected_label in call["subject"]
                assert "Todas las sucursales" in call["html_content"]
                assert "Por sucursal" in call["html_content"]
                assert "Sucursal Matriz" in call["html_content"]
                assert "Sucursal Norte" in call["html_content"]
                assert "cid:access-logo-extended" in call["html_content"]
                assert "&lt;b&gt;Nota ejecutiva&lt;/b&gt;" in call["html_content"]
                assert call["attachment_filename"] == f"reporte_inicio_{period_key}_{today_compact}.csv"
                assert call["attachment_bytes"] is not None
                assert call["attachment_bytes"].startswith(b"\xef\xbb\xbf")

            # Sucursal específica y sin adjunto CSV
            captured_calls.clear()
            branch_res = client.post(
                "/api/dashboard/send-period-report",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc1_id,
                    "period": "7d",
                    "to_email": "gerente@quodo.mx",
                    "subject": "Asunto personalizado Quodo",
                    "notes": "",
                    "attach_csv": False,
                },
                headers=headers,
            )
            assert branch_res.status_code == 200, branch_res.text
            assert len(captured_calls) == 1
            call = captured_calls[0]
            assert call["to_email"] == "gerente@quodo.mx"
            assert call["subject"] == "Asunto personalizado Quodo"
            assert "Sucursal Matriz" in call["html_content"]
            assert "Todas las sucursales" not in call["html_content"]
            assert "Por sucursal" not in call["html_content"]
            assert call["attachment_filename"] is None
            assert call["attachment_bytes"] is None
        finally:
            mailer.send_email_message = orig_send
            db.DB_FILE = orig_db_file


if __name__ == "__main__":
    test_template_rendering()
    test_endpoint_send_period_report()
    print("test_period_email_report: OK")
