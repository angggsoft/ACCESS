"""
Pruebas de Integración: Modo Consolidado "Todas las sucursales" (sucursal_id=0)
Verifica:
  1. /api/dashboard/overview?sucursal_id=0 devuelve active_sucursal_id=0, catálogos de todas las sucursales y `sucursal_nombre`.
  2. `period_stats` calcula totales exactos de checadas, presentes, serie diaria y `by_branch` sin truncar por el límite de `recent_records`.
  3. /api/attendance/records, /api/devices, /api/areas y /api/schedules respetan `sucursal_id=0`.
  4. Al consultar una sucursal específica, mantiene el aislamiento estricto por sucursal.
"""

import sys
import tempfile
import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from fastapi.testclient import TestClient
import core.database as db
import main


def run_tests():
    orig_db_file = db.DB_FILE
    with tempfile.TemporaryDirectory() as tmpdir:
        temp_db = Path(tmpdir) / "test_all_branches.db"
        db.DB_FILE = temp_db
        try:
            db.init_db()
            client = TestClient(main.app)

            r_login = client.post("/api/auth/login", json={"username": "rh.demo", "password": "quodo123"})
            assert r_login.status_code == 200, r_login.text
            headers = {"Authorization": f"Bearer {r_login.json()['token']}"}

            r_comp = client.post(
                "/api/companies",
                json={"nombre": "Consolidado Test", "sucursal_inicial": "Matriz"},
                headers=headers
            )
            assert r_comp.status_code == 200, r_comp.text
            emp_id = r_comp.json()["company"]["empresa_id"]
            suc1_id = r_comp.json()["company"]["sucursal_id"]

            r_br2 = client.post(
                "/api/branches",
                json={"empresa_id": emp_id, "nombre": "Sucursal Norte"},
                headers=headers
            )
            assert r_br2.status_code == 200, r_br2.text
            suc2_id = r_br2.json()["branch"]["id"]

            r_clk1 = client.post(
                "/api/devices",
                json={"empresa_id": emp_id, "sucursal_id": suc1_id, "nombre": "Reloj Matriz", "marca": "HIKVISION"},
                headers=headers
            )
            assert r_clk1.status_code == 200, r_clk1.text
            clk1_id = r_clk1.json()["id"]

            r_clk2 = client.post(
                "/api/devices",
                json={"empresa_id": emp_id, "sucursal_id": suc2_id, "nombre": "Reloj Norte", "marca": "ZKTECO", "serie": "ZK-N-01"},
                headers=headers
            )
            assert r_clk2.status_code == 200, r_clk2.text
            clk2_id = r_clk2.json()["id"]

            # Insertar >110 checadas válidas distribuidas entre ayer y hoy en Sucursal 1 y hoy en Sucursal 2
            today = datetime.date.today()
            yesterday = today - datetime.timedelta(days=1)
            today_str = today.strftime("%Y-%m-%d")
            yest_str = yesterday.strftime("%Y-%m-%d")

            for i in range(1, 116):
                emp_code = str(100 + i)
                hh = 8 + (i % 4)
                mm = i % 60
                dt = f"{today_str}T{hh:02d}:{mm:02d}:00-06:00"
                db.record_checkin(
                    None, emp_code, f"Colab {emp_code}", "AccessControllerEvent", 75,
                    dt, "Reloj Matriz", empresa_id=emp_id, sucursal_id=suc1_id, reloj_id=clk1_id
                )

            for i in range(1, 16):
                emp_code = str(500 + i)
                dt = f"{yest_str}T09:{i:02d}:00-06:00"
                db.record_checkin(
                    None, emp_code, f"Norte {emp_code}", "ZKTecoADMS", 38,
                    dt, "Reloj Norte", empresa_id=emp_id, sucursal_id=suc2_id, reloj_id=clk2_id
                )

            # 1. Overview con sucursal_id=0 ("Todas las sucursales")
            r_all = client.get(
                f"/api/dashboard/overview?empresa_id={emp_id}&sucursal_id=0&period=14d",
                headers=headers
            )
            assert r_all.status_code == 200, r_all.text
            ov = r_all.json()
            assert ov["active_sucursal_id"] == 0, ov["active_sucursal_id"]
            assert len(ov["devices"]) == 2
            assert {d["sucursal_nombre"] for d in ov["devices"]} == {"Matriz", "Sucursal Norte"}
            assert len(ov["areas"]) == 2
            assert len(ov["schedules"]) >= 2
            assert all("sucursal_nombre" in s for s in ov["schedules"])
            assert len(ov["employees"]) == 130

            ps = ov["period_stats"]
            assert ps["valid_checkins"] == 130, f"Se esperaban 130 checadas sin truncar, got {ps}"
            assert ps["present_employees"] == 130, ps
            assert ps["daily_counts"].get(today_str) == 115, ps["daily_counts"]
            assert ps["daily_counts"].get(yest_str) == 15, ps["daily_counts"]
            assert len(ps["by_branch"]) == 2
            b1_stat = next(b for b in ps["by_branch"] if b["id"] == suc1_id)
            b2_stat = next(b for b in ps["by_branch"] if b["id"] == suc2_id)
            assert b1_stat["valid_checkins"] == 115 and b1_stat["devices_total"] == 1
            assert b2_stat["valid_checkins"] == 15 and b2_stat["devices_total"] == 1

            # Verificar filtro period=hoy
            r_hoy = client.get(
                f"/api/dashboard/overview?empresa_id={emp_id}&sucursal_id=0&period=hoy",
                headers=headers
            )
            assert r_hoy.status_code == 200
            assert r_hoy.json()["period_stats"]["valid_checkins"] == 115

            # 2. Endpoints individuales con sucursal_id=0
            r_devs = client.get(f"/api/devices?empresa_id={emp_id}&sucursal_id=0", headers=headers)
            assert r_devs.status_code == 200 and len(r_devs.json()["devices"]) == 2

            r_areas = client.get(f"/api/areas?empresa_id={emp_id}&sucursal_id=0", headers=headers)
            assert r_areas.status_code == 200 and len(r_areas.json()["areas"]) == 2

            r_scheds = client.get(f"/api/schedules?empresa_id={emp_id}&sucursal_id=0", headers=headers)
            assert r_scheds.status_code == 200 and len(r_scheds.json()["schedules"]) >= 2

            r_recs = client.get(f"/api/attendance/records?empresa_id={emp_id}&sucursal_id=0&limit=200", headers=headers)
            assert r_recs.status_code == 200 and len(r_recs.json()["records"]) == 130

            # 3. Consulta filtrada a Sucursal 2 únicamente
            r_s2 = client.get(
                f"/api/dashboard/overview?empresa_id={emp_id}&sucursal_id={suc2_id}&period=14d",
                headers=headers
            )
            assert r_s2.status_code == 200
            ov2 = r_s2.json()
            assert ov2["active_sucursal_id"] == suc2_id
            assert len(ov2["devices"]) == 1 and ov2["devices"][0]["nombre"] == "Reloj Norte"
            assert ov2["period_stats"]["valid_checkins"] == 15
            assert ov2["period_stats"]["present_employees"] == 15

            # 4. Por defecto (sin sucursal_id) en empresa multi-sucursal: overview y reportes cubren TODAS las sucursales
            r_def_ov = client.get(f"/api/dashboard/overview?empresa_id={emp_id}&period=14d", headers=headers)
            assert r_def_ov.status_code == 200
            assert r_def_ov.json()["active_sucursal_id"] == 0
            assert r_def_ov.json()["period_stats"]["valid_checkins"] == 130

            r_rep_def = client.get(
                f"/api/reports/query?type=empleados&empresa_id={emp_id}&start_date={yest_str}&end_date={today_str}",
                headers=headers
            )
            assert r_rep_def.status_code == 200
            assert len(r_rep_def.json()["report"]["data"]) == 130

            r_rep_s2 = client.get(
                f"/api/reports/query?type=empleados&empresa_id={emp_id}&sucursal_id={suc2_id}&start_date={yest_str}&end_date={today_str}",
                headers=headers
            )
            assert r_rep_s2.status_code == 200
            assert len(r_rep_s2.json()["report"]["data"]) == 15

            r_txt_zero = client.get(
                f"/api/reports/export-contpaqi?empresa_id={emp_id}&sucursal_id=0&start_date={yest_str}&end_date={today_str}",
                headers=headers
            )
            r_txt_def = client.get(
                f"/api/reports/export-contpaqi?empresa_id={emp_id}&start_date={yest_str}&end_date={today_str}",
                headers=headers
            )
            assert r_txt_zero.status_code == 200 and r_txt_def.status_code == 200
            assert r_txt_def.text == r_txt_zero.text

            # 5. En empresa de 1 sola sucursal, sin sucursal_id devuelve esa sucursal (no 0)
            r_single = client.post(
                "/api/companies",
                json={"nombre": "Empresa Unica", "sucursal_inicial": "Unica"},
                headers=headers
            )
            assert r_single.status_code == 200
            s_emp_id = r_single.json()["company"]["empresa_id"]
            s_suc_id = r_single.json()["company"]["sucursal_id"]
            r_s_ov = client.get(f"/api/dashboard/overview?empresa_id={s_emp_id}", headers=headers)
            assert r_s_ov.status_code == 200
            assert r_s_ov.json()["active_sucursal_id"] == s_suc_id

            print("=== TODAS LAS PRUEBAS DE 'TODAS LAS SUCURSALES' PASARON (100%) ===")
        finally:
            db.DB_FILE = orig_db_file


if __name__ == "__main__":
    run_tests()
