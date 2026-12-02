"""
Pruebas de Integración: Eliminación segura de sucursales (DELETE /api/branches/{id})
- Solo el OWNER puede eliminar sucursales (MIEMBRO_RH recibe 403).
- No se puede eliminar la única sucursal activa de una empresa (400).
- No se puede eliminar una sucursal con relojes, empleados, checadas o reglas de reloj compartido (400).
- Una sucursal secundaria vacía se elimina limpiamente junto con sus áreas/horarios plantilla.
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


def _create_session(conn, user_id: int, username: str) -> str:
    token = secrets.token_hex(24)
    conn.execute(
        "INSERT INTO sesiones_usuario (token, user_id, username, expires_at) VALUES (?, ?, ?, '2099-01-01 00:00:00')",
        (token, user_id, username)
    )
    conn.commit()
    return token


def run_tests():
    with tempfile.TemporaryDirectory() as tmpdir:
        orig_db = db.DB_FILE
        db.DB_FILE = Path(tmpdir) / "test_branch_delete.db"
        try:
            db.init_db()
            client = TestClient(main.app)
            conn = db.get_conn()
            cur = conn.cursor()

            cur.execute(
                """
                INSERT INTO usuarios_sistema (username, email, password_hash, nombre, rol, rol_sistema, activo, estado_aprobacion)
                VALUES ('owner_u', 'owner@b.local', ?, 'Owner', 'OWNER', 'CLIENTE_RH', 1, 'APROBADO')
                """,
                (db.hash_password("Secret123!"),)
            )
            owner_id = cur.lastrowid
            cur.execute(
                "INSERT INTO suscripciones (user_id, plan, estado, fecha_inicio, fecha_vencimiento, max_empresas, max_relojes) VALUES (?, 'ANUAL', 'ACTIVA', '2026-01-01', '2099-01-01', 5, 5)",
                (owner_id,)
            )

            cur.execute(
                """
                INSERT INTO usuarios_sistema (username, email, password_hash, nombre, rol, rol_sistema, activo, estado_aprobacion)
                VALUES ('member_u', 'member@b.local', ?, 'Member', 'MIEMBRO_RH', 'CLIENTE_RH', 1, 'APROBADO')
                """,
                (db.hash_password("Secret123!"),)
            )
            member_id = cur.lastrowid
            cur.execute(
                "INSERT INTO suscripciones (user_id, plan, estado, fecha_inicio, fecha_vencimiento, max_empresas, max_relojes) VALUES (?, 'ANUAL', 'ACTIVA', '2026-01-01', '2099-01-01', 5, 5)",
                (member_id,)
            )

            cur.execute(
                "INSERT INTO empresas (nombre, rfc, codigo_invitacion, totp_secret, owner_user_id) VALUES ('Corp B', 'CRPB', 'INV-B', 'TOTPB', ?)",
                (owner_id,)
            )
            emp_id = cur.lastrowid
            cur.execute("INSERT INTO empresa_usuarios (empresa_id, user_id, rol_empresa) VALUES (?, ?, 'OWNER')", (emp_id, owner_id))
            cur.execute("INSERT INTO empresa_usuarios (empresa_id, user_id, rol_empresa) VALUES (?, ?, 'MIEMBRO_RH')", (emp_id, member_id))
            cur.execute("INSERT INTO sucursales (empresa_id, codigo, nombre) VALUES (?, 'SUC-01', 'Matriz')", (emp_id,))
            suc1 = cur.lastrowid

            tok_owner = _create_session(conn, owner_id, "owner_u")
            tok_member = _create_session(conn, member_id, "member_u")
            conn.close()

            c_owner = {"access_session": tok_owner}
            c_member = {"access_session": tok_member}

            # 1. No se puede eliminar la única sucursal activa
            r_last = client.delete(f"/api/branches/{suc1}", cookies=c_owner)
            assert r_last.status_code == 400, r_last.text

            # 2. Crear sucursal secundaria vacía
            r_new = client.post(
                "/api/branches",
                cookies=c_owner,
                json={"empresa_id": emp_id, "nombre": "Sucursal Temporal"}
            )
            assert r_new.status_code == 200, r_new.text
            suc2 = r_new.json()["branch"]["id"]

            # 3. MIEMBRO_RH no puede eliminar sucursales (403)
            r_forbidden = client.delete(f"/api/branches/{suc2}", cookies=c_member)
            assert r_forbidden.status_code == 403, r_forbidden.text

            # 4. Si tiene un reloj, bloquea la eliminación (400)
            conn = db.get_conn()
            conn.execute(
                "INSERT INTO relojes (empresa_id, sucursal_id, nombre, ip, webhook_token) VALUES (?, ?, 'Reloj Suc2', '1.1.1.1', 'tok_suc2')",
                (emp_id, suc2)
            )
            conn.commit()
            conn.close()

            r_blocked = client.delete(f"/api/branches/{suc2}", cookies=c_owner)
            assert r_blocked.status_code == 400, r_blocked.text
            assert "reloj" in r_blocked.json()["detail"].lower()

            # 5. Al quitar el reloj, la sucursal vacía se elimina limpiamente
            conn = db.get_conn()
            conn.execute("DELETE FROM relojes WHERE sucursal_id = ?", (suc2,))
            conn.commit()
            conn.close()

            r_ok = client.delete(f"/api/branches/{suc2}", cookies=c_owner)
            assert r_ok.status_code == 200, r_ok.text
            assert r_ok.json()["deleted_branch_id"] == suc2

            conn = db.get_conn()
            assert conn.execute("SELECT id FROM sucursales WHERE id = ?", (suc2,)).fetchone() is None
            assert conn.execute("SELECT COUNT(*) AS c FROM areas WHERE sucursal_id = ?", (suc2,)).fetchone()["c"] == 0
            assert conn.execute("SELECT COUNT(*) AS c FROM horarios WHERE sucursal_id = ?", (suc2,)).fetchone()["c"] == 0
            conn.close()

            print("[OK] Todas las pruebas de eliminacion segura de sucursales pasaron.")
        finally:
            db.DB_FILE = orig_db


if __name__ == "__main__":
    run_tests()
