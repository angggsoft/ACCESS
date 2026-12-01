"""
Pruebas de Integración: Organigrama Jerárquico por Empresa
Verifica:
  1. Columnas responsable_empleado_id y area_padre_id en tabla areas.
  2. Creación/edición de áreas vinculando a un empleado como jefe y un área superior opcional.
  3. Rechazo de auto-referencia y ciclos jerárquicos (A -> B -> A) en POST /api/areas y PATCH /api/areas/{id}/hierarchy.
  4. GET /api/companies/{empresa_id}/org-chart devuelve árbol correcto, jefe sin duplicar en miembros,
     conteo exacto de rama (total_equipo_rama), empleados sin área y filtro por sucursal_id.
  5. Aislamiento multi-tenant (HTTP 403 para usuario sin acceso a la empresa).
  6. Sincronización al renombrar/eliminar empleado jefe y limpiar hijos al eliminar área padre.
"""

import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from fastapi.testclient import TestClient
import core.database as db
import main


def run_tests():
    orig_db_file = db.DB_FILE
    with tempfile.TemporaryDirectory() as tmpdir:
        temp_db = Path(tmpdir) / "test_org_chart.db"
        db.DB_FILE = temp_db
        try:
            db.init_db()
            client = TestClient(main.app)

            # 1. Verificar columnas en esquema
            conn = db.get_conn()
            area_cols = db._table_columns(conn, "areas")
            conn.close()
            assert "responsable_empleado_id" in area_cols, area_cols
            assert "area_padre_id" in area_cols, area_cols

            # Login como rh.demo
            r_login = client.post("/api/auth/login", json={"username": "rh.demo", "password": "quodo123"})
            assert r_login.status_code == 200, r_login.text
            headers = {"Authorization": f"Bearer {r_login.json()['token']}"}

            # Crear empresa y 2 sucursales
            r_comp = client.post(
                "/api/companies",
                json={"nombre": "Quodo Org Test", "sucursal_inicial": "Matriz"},
                headers=headers
            )
            assert r_comp.status_code == 200, r_comp.text
            emp_id = r_comp.json()["company"]["empresa_id"]
            suc1_id = r_comp.json()["company"]["sucursal_id"]

            r_br2 = client.post(
                "/api/branches",
                json={"empresa_id": emp_id, "nombre": "Planta Norte"},
                headers=headers
            )
            assert r_br2.status_code == 200, r_br2.text
            suc2_id = r_br2.json()["branch"]["id"]

            # Crear empleados
            employees_seed = [
                {"empresa_id": emp_id, "sucursal_id": suc1_id, "codigo_empleado": "1", "nombre": "Ana Directora", "puesto": "Directora General", "area_nombre": "Dirección General"},
                {"empresa_id": emp_id, "sucursal_id": suc1_id, "codigo_empleado": "2", "nombre": "Carlos TI", "puesto": "Gerente de TI", "area_nombre": "Tecnología"},
                {"empresa_id": emp_id, "sucursal_id": suc1_id, "codigo_empleado": "3", "nombre": "Luisa Dev", "puesto": "Ingeniera Backend", "area_nombre": "Tecnología"},
                {"empresa_id": emp_id, "sucursal_id": suc1_id, "codigo_empleado": "4", "nombre": "Mario QA", "puesto": "Analista QA", "area_nombre": "Tecnología"},
                {"empresa_id": emp_id, "sucursal_id": suc2_id, "codigo_empleado": "5", "nombre": "Sofía Planta", "puesto": "Jefa de Operaciones", "area_nombre": "Operaciones"},
                {"empresa_id": emp_id, "sucursal_id": suc2_id, "codigo_empleado": "6", "nombre": "Pedro SinArea", "puesto": "Guardia", "area_nombre": "SinAsignar"},
            ]
            for emp_payload in employees_seed:
                r_e = client.post("/api/employees", json=emp_payload, headers=headers)
                assert r_e.status_code == 200, r_e.text

            r_emps = client.get(f"/api/employees?empresa_id={emp_id}&all_branches=true", headers=headers)
            assert r_emps.status_code == 200, r_emps.text
            emps_by_code = {e["codigo_empleado"]: e for e in r_emps.json()["employees"]}

            ana = emps_by_code["1"]
            carlos = emps_by_code["2"]
            sofia = emps_by_code["5"]

            # 2. Crear áreas jerárquicas: Dirección General (raíz) -> Tecnología -> Operaciones (Planta Norte)
            r_dir = client.post(
                "/api/areas",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc1_id,
                    "codigo": "DIR-01",
                    "nombre": "Dirección General",
                    "responsable_empleado_id": ana["id"]
                },
                headers=headers
            )
            assert r_dir.status_code == 200, r_dir.text

            r_areas_list = client.get(f"/api/areas?empresa_id={emp_id}&sucursal_id=0", headers=headers)
            assert r_areas_list.status_code == 200, r_areas_list.text
            dir_area = next(a for a in r_areas_list.json()["areas"] if a["nombre"] == "Dirección General")
            assert dir_area["responsable"] == "Ana Directora"
            assert dir_area["responsable_empleado"]["puesto"] == "Directora General"

            r_ti = client.post(
                "/api/areas",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc1_id,
                    "codigo": "TI-01",
                    "nombre": "Tecnología",
                    "responsable_empleado_id": carlos["id"],
                    "area_padre_id": dir_area["id"]
                },
                headers=headers
            )
            assert r_ti.status_code == 200, r_ti.text

            r_areas_list = client.get(f"/api/areas?empresa_id={emp_id}&sucursal_id=0", headers=headers)
            ti_area = next(a for a in r_areas_list.json()["areas"] if a["nombre"] == "Tecnología")
            assert ti_area["area_padre_nombre"] == "Dirección General"

            # Intentar crear área en sucursal 2 dependiendo de un área de sucursal 1 debe ser rechazado (400)
            r_cross_branch_parent = client.post(
                "/api/areas",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc2_id,
                    "codigo": "OPS-BAD",
                    "nombre": "Operaciones Cruzadas",
                    "responsable_empleado_id": sofia["id"],
                    "area_padre_id": dir_area["id"]
                },
                headers=headers
            )
            assert r_cross_branch_parent.status_code == 400, r_cross_branch_parent.text

            r_ops = client.post(
                "/api/areas",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc2_id,
                    "codigo": "OPS-01",
                    "nombre": "Operaciones",
                    "responsable_empleado_id": sofia["id"]
                },
                headers=headers
            )
            assert r_ops.status_code == 200, r_ops.text
            r_areas_list = client.get(f"/api/areas?empresa_id={emp_id}&sucursal_id=0", headers=headers)
            ops_area = next(a for a in r_areas_list.json()["areas"] if a["nombre"] == "Operaciones")

            # 3. Prevención de auto-referencia y ciclos
            r_self = client.patch(
                f"/api/areas/{dir_area['id']}/hierarchy",
                json={"area_padre_id": dir_area["id"]},
                headers=headers
            )
            assert r_self.status_code == 400, r_self.text

            r_cycle = client.patch(
                f"/api/areas/{dir_area['id']}/hierarchy",
                json={"area_padre_id": ti_area["id"]},
                headers=headers
            )
            assert r_cycle.status_code == 400, r_cycle.text

            r_cycle_post = client.post(
                "/api/areas",
                json={
                    "id": dir_area["id"],
                    "empresa_id": emp_id,
                    "sucursal_id": suc1_id,
                    "nombre": "Dirección General",
                    "responsable_empleado_id": ana["id"],
                    "area_padre_id": ti_area["id"]
                },
                headers=headers
            )
            assert r_cycle_post.status_code == 400, r_cycle_post.text

            # 4. Consultar organigrama consolidado (2 áreas semilla 'General' + 3 áreas creadas = 5 áreas)
            r_org = client.get(f"/api/companies/{emp_id}/org-chart", headers=headers)
            assert r_org.status_code == 200, r_org.text
            org = r_org.json()["org_chart"]

            assert org["stats"]["total_empleados"] == 6
            assert org["stats"]["total_areas"] == 5
            assert org["stats"]["areas_con_jefe"] == 3
            assert org["stats"]["sin_area_count"] == 1
            assert len(org["unassigned_employees"]) == 1
            assert org["unassigned_employees"][0]["codigo_empleado"] == "6"

            roots_by_name = {r["nombre"]: r for r in org["tree"]}
            assert "Dirección General" in roots_by_name
            root = roots_by_name["Dirección General"]
            assert root["nombre"] == "Dirección General"
            assert root["jefe"]["id"] == ana["id"]
            assert len(root["miembros"]) == 0, "El jefe no debe duplicarse en miembros"
            assert root["total_equipo_rama"] == 4

            children_by_name = {c["nombre"]: c for c in root["children"]}
            assert "Tecnología" in children_by_name
            assert "Operaciones" not in children_by_name, "No debe combinar áreas de sucursales diferentes"
            ti_node = children_by_name["Tecnología"]
            assert ti_node["jefe"]["id"] == carlos["id"]
            assert [m["codigo_empleado"] for m in ti_node["miembros"]] == ["3", "4"]
            assert ti_node["total_equipo_rama"] == 3

            # Verificar branch_trees separados por sucursal
            branch_trees_by_id = {b["id"]: b for b in org["branch_trees"]}
            assert set(branch_trees_by_id.keys()) == {suc1_id, suc2_id}
            assert any(r["nombre"] == "Dirección General" for r in branch_trees_by_id[suc1_id]["roots"])
            assert any(r["nombre"] == "Operaciones" for r in branch_trees_by_id[suc2_id]["roots"])

            # 4b. Organigrama filtrado por sucursal 2 (Planta Norte: semilla 'General' + 'Operaciones')
            r_org_s2 = client.get(f"/api/companies/{emp_id}/org-chart?sucursal_id={suc2_id}", headers=headers)
            assert r_org_s2.status_code == 200, r_org_s2.text
            org_s2 = r_org_s2.json()["org_chart"]
            assert org_s2["stats"]["total_areas"] == 2
            assert org_s2["stats"]["total_empleados"] == 2
            s2_roots_by_name = {r["nombre"]: r for r in org_s2["tree"]}
            assert "Operaciones" in s2_roots_by_name
            assert s2_roots_by_name["Operaciones"]["jefe"]["id"] == sofia["id"]

            # 5. Aislamiento multi-tenant: usuario externo no puede consultar ni editar jerarquía
            reg_other = db.register_pending_user("Otro RH", "otro.rh@example.com", "Pass1234")
            assert reg_other.get("ok"), reg_other
            conn = db.get_conn()
            conn.execute(
                "UPDATE usuarios_sistema SET activo = 1, estado_aprobacion = 'APROBADO', email_verificado = 1 WHERE LOWER(email) = 'otro.rh@example.com'"
            )
            other_uid = conn.execute(
                "SELECT id FROM usuarios_sistema WHERE LOWER(email) = 'otro.rh@example.com'"
            ).fetchone()["id"]
            conn.execute(
                "UPDATE suscripciones SET estado = 'ACTIVA', fecha_vencimiento = '2030-12-31' WHERE user_id = ?",
                (other_uid,)
            )
            conn.commit()
            conn.close()
            other_client = TestClient(main.app)
            r_login_other = other_client.post("/api/auth/login", json={"username": "otro.rh@example.com", "password": "Pass1234"})
            assert r_login_other.status_code == 200, r_login_other.text
            other_headers = {"Authorization": f"Bearer {r_login_other.json()['token']}"}

            r_forbidden = other_client.get(f"/api/companies/{emp_id}/org-chart", headers=other_headers)
            assert r_forbidden.status_code == 403, r_forbidden.text
            r_forbidden_patch = other_client.patch(
                f"/api/areas/{ti_area['id']}/hierarchy",
                json={"responsable_empleado_id": None},
                headers=other_headers
            )
            assert r_forbidden_patch.status_code == 403, r_forbidden_patch.text

            # 6. Sincronización al renombrar empleado jefe y al eliminar empleado / área padre
            r_rename = client.post(
                "/api/employees",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc1_id,
                    "codigo_empleado": "2",
                    "nombre": "Carlos CTO",
                    "puesto": "CTO",
                    "area_nombre": "Tecnología"
                },
                headers=headers
            )
            assert r_rename.status_code == 200, r_rename.text
            r_areas_after_rename = client.get(f"/api/areas?empresa_id={emp_id}&sucursal_id=0", headers=headers)
            ti_after_rename = next(a for a in r_areas_after_rename.json()["areas"] if a["id"] == ti_area["id"])
            assert ti_after_rename["responsable"] == "Carlos CTO"

            # Eliminar empleado jefe limpia responsable_empleado_id
            r_del_emp = client.delete(f"/api/employees/2?empresa_id={emp_id}", headers=headers)
            assert r_del_emp.status_code == 200, r_del_emp.text
            r_areas_after_del_emp = client.get(f"/api/areas?empresa_id={emp_id}&sucursal_id=0", headers=headers)
            ti_after_del_emp = next(a for a in r_areas_after_del_emp.json()["areas"] if a["id"] == ti_area["id"])
            assert ti_after_del_emp["responsable_empleado_id"] is None
            assert ti_after_del_emp["responsable"] == "Por asignar"

            # Eliminar área padre limpia area_padre_id en hijas
            r_del_dir = client.delete(f"/api/areas/{dir_area['id']}", headers=headers)
            assert r_del_dir.status_code == 200, r_del_dir.text
            r_areas_after_del_dir = client.get(f"/api/areas?empresa_id={emp_id}&sucursal_id=0", headers=headers)
            ti_after_del_dir = next(a for a in r_areas_after_del_dir.json()["areas"] if a["id"] == ti_area["id"])
            ops_after_del_dir = next(a for a in r_areas_after_del_dir.json()["areas"] if a["id"] == ops_area["id"])
            assert ti_after_del_dir["area_padre_id"] is None
            assert ops_after_del_dir["area_padre_id"] is None

            # 7. Backfill idempotente en init_db() cuando responsable coincide con un empleado
            luisa = emps_by_code["3"]
            conn = db.get_conn()
            conn.execute(
                "UPDATE areas SET responsable = 'Luisa Dev', responsable_empleado_id = NULL WHERE id = ?",
                (ti_area["id"],)
            )
            conn.commit()
            conn.close()
            db.init_db()
            conn = db.get_conn()
            backfilled = conn.execute(
                "SELECT responsable_empleado_id FROM areas WHERE id = ?",
                (ti_area["id"],)
            ).fetchone()
            conn.close()
            assert backfilled["responsable_empleado_id"] == luisa["id"]

            print("=== TODAS LAS PRUEBAS DE ORGANIGRAMA JERÁRQUICO PASARON (100%) ===")
        finally:
            db.DB_FILE = orig_db_file


if __name__ == "__main__":
    run_tests()
