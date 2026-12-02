"""
Pruebas de Integración: Relojes Checadores Multi-Empresa (Ruteo por ID del Reloj)
- Por defecto un reloj funciona en modo estándar (todas las checadas van a su empresa/sucursal).
- Al activar modo multi-empresa, se asignan IDs separados por comas (y rangos) a otras empresas
  del MISMO usuario/propietario.
- Bloquea asignar empresas de otro propietario y bloquea IDs duplicados entre empresas.
- Enruta eventos Hikvision Push y ZKTeco ADMS al (empresa_id, sucursal_id) correcto.
- Respeta política de IDs no asignados: EMPRESA_BASE (default) e IGNORAR.
- Las empresas secundarias ven el reloj en modo solo lectura (is_shared_readonly=True, sin webhook_token).
"""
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


def _create_session_cookie(conn, user_id: int, username: str) -> str:
    token = secrets.token_hex(24)
    conn.execute(
        "INSERT INTO sesiones_usuario (token, user_id, username, expires_at) VALUES (?, ?, ?, '2099-01-01 00:00:00')",
        (token, user_id, username)
    )
    conn.commit()
    return token


def run_tests():
    with tempfile.TemporaryDirectory() as tmpdir:
        orig_db_file = db.DB_FILE
        db.DB_FILE = Path(tmpdir) / "test_multicompany_clock.db"

        try:
            db.init_db()
            client = TestClient(main.app)

            conn = db.get_conn()
            cur = conn.cursor()

            # Usuario A (dueño de Empresa Alpha y Empresa Beta)
            cur.execute(
                """
                INSERT INTO usuarios_sistema (username, email, password_hash, nombre, rol, rol_sistema, activo, estado_aprobacion)
                VALUES ('admin_grupo', 'admin@grupo.local', ?, 'Admin Grupo', 'OWNER', 'CLIENTE_RH', 1, 'APROBADO')
                """,
                (db.hash_password("Secret123!"),)
            )
            user_a = cur.lastrowid
            cur.execute(
                "INSERT INTO suscripciones (user_id, plan, estado, fecha_inicio, fecha_vencimiento, max_empresas, max_relojes) VALUES (?, 'ANUAL', 'ACTIVA', '2026-01-01', '2099-01-01', 5, 5)",
                (user_a,)
            )

            # Usuario B (dueño de Empresa Ajena — no debe poder vincularse al reloj de Usuario A)
            cur.execute(
                """
                INSERT INTO usuarios_sistema (username, email, password_hash, nombre, rol, rol_sistema, activo, estado_aprobacion)
                VALUES ('otro_admin', 'otro@externo.local', ?, 'Otro Admin', 'OWNER', 'CLIENTE_RH', 1, 'APROBADO')
                """,
                (db.hash_password("Secret123!"),)
            )
            user_b = cur.lastrowid
            cur.execute(
                "INSERT INTO suscripciones (user_id, plan, estado, fecha_inicio, fecha_vencimiento, max_empresas, max_relojes) VALUES (?, 'ANUAL', 'ACTIVA', '2026-01-01', '2099-01-01', 5, 5)",
                (user_b,)
            )

            # Crear Empresa Alpha (dueña del reloj), Empresa Beta (mismo dueño) y Empresa Ajena (otro dueño)
            cur.execute(
                "INSERT INTO empresas (nombre, rfc, codigo_invitacion, totp_secret, owner_user_id) VALUES ('Empresa Alpha', 'ALP01', 'INV-ALP', 'TOTPALP', ?)",
                (user_a,)
            )
            emp_alpha = cur.lastrowid
            cur.execute("INSERT INTO empresa_usuarios (empresa_id, user_id, rol_empresa) VALUES (?, ?, 'OWNER')", (emp_alpha, user_a))
            cur.execute("INSERT INTO sucursales (empresa_id, codigo, nombre) VALUES (?, 'ALP-01', 'Matriz Alpha')", (emp_alpha,))
            suc_alpha = cur.lastrowid

            cur.execute(
                "INSERT INTO empresas (nombre, rfc, codigo_invitacion, totp_secret, owner_user_id) VALUES ('Empresa Beta', 'BET01', 'INV-BET', 'TOTPBET', ?)",
                (user_a,)
            )
            emp_beta = cur.lastrowid
            cur.execute("INSERT INTO empresa_usuarios (empresa_id, user_id, rol_empresa) VALUES (?, ?, 'OWNER')", (emp_beta, user_a))
            cur.execute("INSERT INTO sucursales (empresa_id, codigo, nombre) VALUES (?, 'BET-01', 'Sucursal Beta Norte')", (emp_beta,))
            suc_beta = cur.lastrowid

            cur.execute(
                "INSERT INTO empresas (nombre, rfc, codigo_invitacion, totp_secret, owner_user_id) VALUES ('Empresa Ajena', 'AJE01', 'INV-AJE', 'TOTPAJE', ?)",
                (user_b,)
            )
            emp_ajena = cur.lastrowid
            # Incluso si user_a fuera miembro invitado de Empresa Ajena, no debe poder compartir su reloj con otro propietario
            cur.execute("INSERT INTO empresa_usuarios (empresa_id, user_id, rol_empresa) VALUES (?, ?, 'OWNER')", (emp_ajena, user_b))
            cur.execute("INSERT INTO empresa_usuarios (empresa_id, user_id, rol_empresa) VALUES (?, ?, 'MIEMBRO_RH')", (emp_ajena, user_a))
            cur.execute("INSERT INTO sucursales (empresa_id, codigo, nombre) VALUES (?, 'AJE-01', 'Matriz Ajena')", (emp_ajena,))
            suc_ajena = cur.lastrowid

            # Reloj Hikvision y Reloj ZKTeco en Empresa Alpha
            cur.execute(
                """
                INSERT INTO relojes (empresa_id, sucursal_id, nombre, marca, serie, ip, webhook_token)
                VALUES (?, ?, 'Reloj Recepción Compartida', 'HIKVISION', 'HIK-SHARED-1', '192.168.1.50', 'hik_shared_tok')
                """,
                (emp_alpha, suc_alpha)
            )
            hik_id = cur.lastrowid

            cur.execute(
                """
                INSERT INTO relojes (empresa_id, sucursal_id, nombre, marca, serie, ip, webhook_token)
                VALUES (?, ?, 'Reloj ZKTeco Compartido', 'ZKTECO', 'ZKSHARED001', '192.168.1.51', 'zk_shared_tok')
                """,
                (emp_alpha, suc_alpha)
            )
            zk_id = cur.lastrowid

            token_a = _create_session_cookie(conn, user_a, "admin_grupo")
            conn.close()

            cookies_a = {"access_session": token_a}

            # 1. Por defecto (modo normal): checada de #130 cae a Empresa Alpha
            r_hik0 = client.post(
                "/api/v1/webhooks/hikvision/hik_shared_tok",
                json={
                    "eventType": "AccessControllerEvent",
                    "majorEventType": 5,
                    "subEventType": 75,
                    "employeeNoString": "130",
                    "name": "Carlos Beta",
                    "dateTime": "2026-12-01T08:00:00-06:00",
                    "serialNo": 1001,
                }
            )
            assert r_hik0.status_code == 200 and r_hik0.json()["inserted"] is True
            conn = db.get_conn()
            row0 = conn.execute("SELECT empresa_id, sucursal_id FROM checadas WHERE codigo_empleado = '130'").fetchone()
            conn.close()
            assert int(row0["empresa_id"]) == emp_alpha and int(row0["sucursal_id"]) == suc_alpha

            # 2. Consultar GET /api/devices/{id}/routing: solo debe listar Empresa Beta (NO Empresa Ajena) y mostrar ID detectado #130
            r_get = client.get(f"/api/devices/{hik_id}/routing", cookies=cookies_a)
            assert r_get.status_code == 200, r_get.text
            cfg = r_get.json()
            assert cfg["es_compartido"] is False
            avail_ids = [c["id"] for c in cfg["available_companies"]]
            assert emp_beta in avail_ids
            assert emp_ajena not in avail_ids
            assert any(d["codigo_empleado"] == "130" for d in cfg["detected_ids"])

            # 3. Intentar asignar Empresa Ajena (otro propietario) -> debe rechazarse 403
            r_bad_owner = client.put(
                f"/api/devices/{hik_id}/routing",
                cookies=cookies_a,
                json={
                    "es_compartido": True,
                    "politica_no_asignados": "EMPRESA_BASE",
                    "routes": [{"empresa_destino_id": emp_ajena, "sucursal_destino_id": suc_ajena, "ids_text": "130"}]
                }
            )
            assert r_bad_owner.status_code == 403, r_bad_owner.text

            # 4. Guardar configuración multi-empresa con comas y rango (130, 140, 200-202) hacia Empresa Beta
            r_save = client.put(
                f"/api/devices/{hik_id}/routing",
                cookies=cookies_a,
                json={
                    "es_compartido": True,
                    "politica_no_asignados": "EMPRESA_BASE",
                    "routes": [{
                        "empresa_destino_id": emp_beta,
                        "sucursal_destino_id": suc_beta,
                        "ids_text": "130, 140, 200-202"
                    }]
                }
            )
            assert r_save.status_code == 200, r_save.text
            saved = r_save.json()
            assert saved["es_compartido"] is True
            assert saved["routes"][0]["ids"] == ["130", "140", "200", "201", "202"]

            # 5. Checada de #140 (asignado a Beta) -> cae a Empresa Beta; #500 (no asignado) -> cae a Empresa Alpha (EMPRESA_BASE)
            for emp_no, nombre, dt, ser in [
                ("140", "Ana Beta", "2026-12-02T08:05:00-06:00", 1002),
                ("500", "Luis Alpha", "2026-12-02T08:06:00-06:00", 1003),
            ]:
                r = client.post(
                    "/api/v1/webhooks/hikvision/hik_shared_tok",
                    json={
                        "eventType": "AccessControllerEvent",
                        "majorEventType": 5,
                        "subEventType": 75,
                        "employeeNoString": emp_no,
                        "name": nombre,
                        "dateTime": dt,
                        "serialNo": ser,
                    }
                )
                assert r.status_code == 200 and r.json()["inserted"] is True

            conn = db.get_conn()
            c_140 = conn.execute("SELECT empresa_id, sucursal_id FROM checadas WHERE codigo_empleado = '140'").fetchone()
            c_500 = conn.execute("SELECT empresa_id, sucursal_id FROM checadas WHERE codigo_empleado = '500'").fetchone()
            e_140_beta = conn.execute("SELECT id FROM empleados WHERE empresa_id = ? AND codigo_empleado = '140'", (emp_beta,)).fetchone()
            e_140_alpha = conn.execute("SELECT id FROM empleados WHERE empresa_id = ? AND codigo_empleado = '140'", (emp_alpha,)).fetchone()
            conn.close()
            assert int(c_140["empresa_id"]) == emp_beta and int(c_140["sucursal_id"]) == suc_beta
            assert int(c_500["empresa_id"]) == emp_alpha and int(c_500["sucursal_id"]) == suc_alpha
            assert e_140_beta is not None and e_140_alpha is None

            # 6. Cambiar política a IGNORAR en ZKTeco ADMS: #130 -> Beta, #999 -> ignorado
            r_save_zk = client.put(
                f"/api/devices/{zk_id}/routing",
                cookies=cookies_a,
                json={
                    "es_compartido": True,
                    "politica_no_asignados": "IGNORAR",
                    "routes": [{
                        "empresa_destino_id": emp_beta,
                        "sucursal_destino_id": suc_beta,
                        "ids_text": "130, 140"
                    }]
                }
            )
            assert r_save_zk.status_code == 200, r_save_zk.text

            zk_payload = "130\t2026-12-02 09:00:00\t0\t1\t0\t0\n999\t2026-12-02 09:01:00\t0\t1\t0\t0\n"
            r_zk = client.post(
                "/iclock/cdata?SN=ZKSHARED001&table=ATTLOG",
                content=zk_payload.encode("utf-8"),
                headers={"Content-Type": "text/plain"}
            )
            assert r_zk.status_code == 200
            assert r_zk.text.strip() == "OK: 2"

            conn = db.get_conn()
            c_zk_130 = conn.execute("SELECT empresa_id, sucursal_id FROM checadas WHERE codigo_empleado = '130' AND reloj_id = ?", (zk_id,)).fetchone()
            c_zk_999 = conn.execute("SELECT id FROM checadas WHERE codigo_empleado = '999'").fetchone()
            conn.close()
            assert c_zk_130 is not None and int(c_zk_130["empresa_id"]) == emp_beta
            assert c_zk_999 is None

            # 7. Empresa Beta ve los relojes compartidos en modo SOLO LECTURA en GET /api/devices (sin webhook_token)
            r_beta_devs = client.get(f"/api/devices?empresa_id={emp_beta}&sucursal_id={suc_beta}", cookies=cookies_a)
            assert r_beta_devs.status_code == 200, r_beta_devs.text
            beta_devs = r_beta_devs.json()["devices"]
            assert len(beta_devs) == 2
            hik_ro = next(d for d in beta_devs if d["id"] == hik_id)
            assert hik_ro["is_shared_readonly"] is True
            assert hik_ro["owner_empresa_nombre"] == "Empresa Alpha"
            assert hik_ro["webhook_token"] == ""
            assert hik_ro["assigned_ids"] == ["130", "140", "200", "201", "202"]
            assert hik_ro["records_count"] == 1  # solo la checada de #140 en Beta

            # 8. Empresa Alpha ve sus relojes propios con resumen multi-empresa
            r_alpha_devs = client.get(f"/api/devices?empresa_id={emp_alpha}&sucursal_id={suc_alpha}", cookies=cookies_a)
            assert r_alpha_devs.status_code == 200
            hik_own = next(d for d in r_alpha_devs.json()["devices"] if d["id"] == hik_id)
            assert hik_own["is_shared_readonly"] is False
            assert hik_own["es_compartido"] is True
            assert hik_own["shared_companies_count"] == 1
            assert hik_own["shared_ids_count"] == 5

            # 9. Sincronización de historial previo (sync_history=True):
            # La checada inicial de #130 (que había caído en Alpha antes de compartir el reloj)
            # debe moverse a Beta y limpiar la ficha huérfana de #130 en Alpha.
            r_sync = client.put(
                f"/api/devices/{hik_id}/routing",
                cookies=cookies_a,
                json={
                    "es_compartido": True,
                    "politica_no_asignados": "EMPRESA_BASE",
                    "sync_history": True,
                    "routes": [{
                        "empresa_destino_id": emp_beta,
                        "sucursal_destino_id": suc_beta,
                        "ids_text": "130, 140, 200-202"
                    }]
                }
            )
            assert r_sync.status_code == 200, r_sync.text
            hs = r_sync.json().get("history_sync")
            assert hs is not None and hs["moved_records"] == 1
            assert hs["cleaned_orphan_employees"] == 1

            conn = db.get_conn()
            c_130_hik = conn.execute(
                "SELECT empresa_id, sucursal_id FROM checadas WHERE reloj_id = ? AND codigo_empleado = '130'",
                (hik_id,)
            ).fetchone()
            emp_130_alpha = conn.execute(
                "SELECT id FROM empleados WHERE empresa_id = ? AND codigo_empleado = '130'",
                (emp_alpha,)
            ).fetchone()
            emp_130_beta = conn.execute(
                "SELECT id, nombre FROM empleados WHERE empresa_id = ? AND codigo_empleado = '130'",
                (emp_beta,)
            ).fetchone()
            conn.close()
            assert int(c_130_hik["empresa_id"]) == emp_beta and int(c_130_hik["sucursal_id"]) == suc_beta
            assert emp_130_alpha is None
            assert emp_130_beta is not None and emp_130_beta["nombre"] == "Carlos Beta"

            print("[OK] Todas las pruebas de relojes multi-empresa pasaron correctamente.")
        finally:
            db.DB_FILE = orig_db_file


if __name__ == "__main__":
    run_tests()
