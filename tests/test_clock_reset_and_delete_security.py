"""
Pruebas de Integración: Reinicio de historial y eliminación segura de relojes
- Reloj vacío (0 checadas): eliminación directa sin contraseña ni código.
- Reloj con historial (>0 checadas): exclusivo OWNER + contraseña + código de 6 dígitos enviado únicamente al correo del admin.
- Limpieza por rango de fechas, limpieza total y limpieza opcional de empleados huérfanos.
"""
import re
import secrets
import sys
import tempfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from fastapi.testclient import TestClient
import main
import core.database as db
import core.mailer as mailer


def run_tests():
    with tempfile.TemporaryDirectory() as tmpdir:
        orig_db_file = db.DB_FILE
        orig_send = mailer.send_email_message
        orig_sys_cfg = db.get_system_email_config
        sent_emails = []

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
                "smtp_password": "secret",
                "is_configured": True
            }

        db.DB_FILE = Path(tmpdir) / "test_clock_sec.db"
        mailer.send_email_message = fake_send_email_message
        db.get_system_email_config = fake_sys_cfg

        try:
            db.init_db()
            client = TestClient(main.app)

            # Crear OWNER y MIEMBRO_RH en la misma empresa
            owner_pwd = "OwnerSecret123!"
            member_pwd = "MemberSecret123!"
            conn = db.get_conn()
            cur = conn.cursor()
            cur.execute("""
                INSERT INTO usuarios_sistema (username, email, password_hash, nombre, rol, rol_sistema, activo, estado_aprobacion, email_verificado)
                VALUES ('owner.test', 'admin.empresa@example.com', ?, 'Admin Empresa', 'Director', 'CLIENTE_RH', 1, 'APROBADO', 1)
            """, (db.hash_password(owner_pwd),))
            owner_id = cur.lastrowid

            cur.execute("""
                INSERT INTO usuarios_sistema (username, email, password_hash, nombre, rol, rol_sistema, activo, estado_aprobacion, email_verificado)
                VALUES ('member.test', 'miembro.rh@example.com', ?, 'Miembro RH', 'RH', 'CLIENTE_RH', 1, 'APROBADO', 1)
            """, (db.hash_password(member_pwd),))
            member_id = cur.lastrowid

            for uid in (owner_id, member_id):
                cur.execute("""
                    INSERT INTO suscripciones (user_id, plan, estado, fecha_inicio, fecha_vencimiento, max_empresas, max_relojes)
                    VALUES (?, 'ANUAL', 'ACTIVA', '2026-01-01', '2028-12-31', 5, 10)
                """, (uid,))
            conn.commit()
            conn.close()

            emp_info = db.create_company_for_user(owner_id, "Empresa Pruebas", "EPR010101AAA", "Tech")
            emp_id = emp_info["empresa_id"]
            suc_id = emp_info["sucursal_id"]

            conn = db.get_conn()
            conn.execute(
                "INSERT INTO empresa_usuarios (empresa_id, user_id, rol_empresa) VALUES (?, ?, 'MIEMBRO_RH')",
                (emp_id, member_id)
            )
            conn.commit()
            conn.close()

            owner_token = db.create_user_session(owner_id, "owner.test")
            member_token = db.create_user_session(member_id, "member.test")
            owner_hdr = {"Authorization": f"Bearer {owner_token}"}
            member_hdr = {"Authorization": f"Bearer {member_token}"}

            # 1. Crear reloj vacío y eliminarlo SIN contraseña ni código
            r_empty = client.post("/api/devices", headers=owner_hdr, json={
                "empresa_id": emp_id, "sucursal_id": suc_id,
                "marca": "HIKVISION", "nombre": "Reloj Vacío"
            })
            assert r_empty.status_code == 200, r_empty.text
            empty_id = r_empty.json()["id"]

            r_del_empty = client.delete(f"/api/devices/{empty_id}", headers=owner_hdr)
            assert r_del_empty.status_code == 200, r_del_empty.text
            assert r_del_empty.json()["ok"] is True

            # 2. Crear reloj de pruebas con historial y otro reloj real
            r_test = client.post("/api/devices", headers=owner_hdr, json={
                "empresa_id": emp_id, "sucursal_id": suc_id,
                "marca": "ZKTECO", "nombre": "Reloj Pruebas", "serie": "ZKTEST001"
            })
            assert r_test.status_code == 200, r_test.text
            test_clk_id = r_test.json()["id"]

            r_real = client.post("/api/devices", headers=owner_hdr, json={
                "empresa_id": emp_id, "sucursal_id": suc_id,
                "marca": "ZKTECO", "nombre": "Reloj Real", "serie": "ZKREAL002"
            })
            assert r_real.status_code == 200, r_real.text
            real_clk_id = r_real.json()["id"]

            # Insertar checadas: Emp 101 solo en Reloj Pruebas, Emp 102 en ambos relojes
            db.record_checkin(None, "101", "Empleado Prueba", "ZKTecoADMS", 38, "2026-11-28T09:00:00-06:00", "Reloj Pruebas", empresa_id=emp_id, sucursal_id=suc_id, reloj_id=test_clk_id)
            db.record_checkin(None, "101", "Empleado Prueba", "ZKTecoADMS", 38, "2026-11-30T09:00:00-06:00", "Reloj Pruebas", empresa_id=emp_id, sucursal_id=suc_id, reloj_id=test_clk_id)
            db.record_checkin(None, "102", "Empleado Real", "ZKTecoADMS", 38, "2026-11-30T09:05:00-06:00", "Reloj Pruebas", empresa_id=emp_id, sucursal_id=suc_id, reloj_id=test_clk_id)
            db.record_checkin(None, "102", "Empleado Real", "ZKTecoADMS", 38, "2026-11-30T10:00:00-06:00", "Reloj Real", empresa_id=emp_id, sucursal_id=suc_id, reloj_id=real_clk_id)

            # 3. Verificar que MIEMBRO_RH NO puede pedir código, reiniciar ni eliminar reloj con historial
            assert client.post(f"/api/devices/{test_clk_id}/security-code", headers=member_hdr, json={"action": "RESET_RECORDS"}).status_code == 403
            assert client.post(f"/api/devices/{test_clk_id}/reset-records", headers=member_hdr, json={"password": member_pwd, "code": "000000"}).status_code == 403
            assert client.delete(f"/api/devices/{test_clk_id}", headers=member_hdr).status_code == 403

            # 4. OWNER solicita código para RESET_RECORDS -> debe enviarse ÚNICAMENTE al correo del admin
            r_code1 = client.post(f"/api/devices/{test_clk_id}/security-code", headers=owner_hdr, json={"action": "RESET_RECORDS"})
            assert r_code1.status_code == 200, r_code1.text
            assert len(sent_emails) == 1
            assert sent_emails[0]["to"] == "admin.empresa@example.com"
            m = re.search(r"\b(\d{6})\b", sent_emails[0]["text"])
            assert m, f"No 6-digit code in email: {sent_emails[0]['text']}"
            code1 = m.group(1)

            # Contraseña incorrecta -> 401
            r_bad_pwd = client.post(f"/api/devices/{test_clk_id}/reset-records", headers=owner_hdr, json={
                "password": "WrongPassword", "code": code1, "scope": "range", "date_from": "2026-11-30", "date_to": "2026-11-30"
            })
            assert r_bad_pwd.status_code == 401

            # Código incorrecto -> 400
            r_bad_code = client.post(f"/api/devices/{test_clk_id}/reset-records", headers=owner_hdr, json={
                "password": owner_pwd, "code": "999999" if code1 != "999999" else "111111",
                "scope": "range", "date_from": "2026-11-30", "date_to": "2026-11-30"
            })
            assert r_bad_code.status_code == 400

            # Reinicio por rango (solo 2026-11-30) -> borra 2 registros, queda 1 (del 2026-11-28)
            r_reset = client.post(f"/api/devices/{test_clk_id}/reset-records", headers=owner_hdr, json={
                "password": owner_pwd, "code": code1,
                "scope": "range", "date_from": "2026-11-30", "date_to": "2026-11-30",
                "delete_orphan_employees": False
            })
            assert r_reset.status_code == 200, r_reset.text
            assert r_reset.json()["deleted_records"] == 2
            assert r_reset.json()["remaining_records"] == 1

            # 5. Eliminar reloj de pruebas con historial restante + borrar registros y empleados huérfanos
            # Sin código/contraseña debe fallar (401)
            assert client.delete(f"/api/devices/{test_clk_id}", headers=owner_hdr).status_code == 401

            r_code2 = client.post(f"/api/devices/{test_clk_id}/security-code", headers=owner_hdr, json={"action": "DELETE_CLOCK"})
            assert r_code2.status_code == 200, r_code2.text
            assert sent_emails[-1]["to"] == "admin.empresa@example.com"
            code2 = re.search(r"\b(\d{6})\b", sent_emails[-1]["text"]).group(1)

            r_del = client.request("DELETE", f"/api/devices/{test_clk_id}", headers=owner_hdr, json={
                "password": owner_pwd,
                "code": code2,
                "delete_records": True,
                "delete_orphan_employees": True
            })
            assert r_del.status_code == 200, r_del.text
            assert r_del.json()["deleted_records"] == 1
            assert r_del.json()["deleted_employees"] == 1  # Emp 101 borrado, Emp 102 conservado

            # Verificar estado final: Emp 102 y Reloj Real siguen intactos
            conn = db.get_conn()
            emps = [r["codigo_empleado"] for r in conn.execute("SELECT codigo_empleado FROM empleados WHERE empresa_id = ?", (emp_id,)).fetchall()]
            clks = [r["id"] for r in conn.execute("SELECT id FROM relojes WHERE empresa_id = ?", (emp_id,)).fetchall()]
            chks = conn.execute("SELECT COUNT(*) AS c FROM checadas WHERE empresa_id = ?", (emp_id,)).fetchone()["c"]
            conn.close()
            assert emps == ["102"], f"Expected only ['102'], got {emps}"
            assert clks == [real_clk_id], f"Expected only [{real_clk_id}], got {clks}"
            assert chks == 1, f"Expected 1 remaining checkin on Reloj Real, got {chks}"

            print("ALL CLOCK RESET & DELETE SECURITY TESTS PASSED!")
        finally:
            db.DB_FILE = orig_db_file
            mailer.send_email_message = orig_send
            db.get_system_email_config = orig_sys_cfg


if __name__ == "__main__":
    run_tests()
