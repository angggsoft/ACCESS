"""
Pruebas de Integración: Horario de Comida Configurable (por Duración o Bloque Fijo)
Verifica:
- Migración idempotente de columnas comida_* en horarios
- Validaciones 400 en POST /api/schedules
- Horario sin comida (Administrativo: comida_activa=0)
- Horario con comida por duración (flexible, dentro/fuera de tolerancia, sin registro, incompleta)
- Horario con comida por bloque fijo (omisión automática en día corto, horas_semanales netas, horas extra)
- Separación de incidencias de comida respecto a retardos de entrada y CONTPAQi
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
        temp_db = Path(tmpdir) / "test_lunch_schedule.db"
        db.DB_FILE = temp_db
        try:
            db.init_db()
            db.init_db()  # Idempotencia de migración comida_*
            client = TestClient(main.app)

            # 1. Login y crear empresa/sucursal de prueba
            r_login = client.post("/api/auth/login", json={"username": "rh.demo", "password": "quodo123"})
            assert r_login.status_code == 200, f"Login failed: {r_login.text}"
            headers = {"Authorization": f"Bearer {r_login.json()['token']}"}

            r_comp = client.post(
                "/api/companies",
                json={"nombre": "Planta Alimentos Test", "sucursal_inicial": "Matriz"},
                headers=headers
            )
            assert r_comp.status_code == 200, r_comp.text
            emp_id = r_comp.json()["company"]["empresa_id"]
            suc_id = r_comp.json()["company"]["sucursal_id"]

            # Verificar columnas comida_* en horarios
            conn = db.get_conn()
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(horarios)").fetchall()}
            conn.close()
            for expected_col in (
                "comida_activa",
                "comida_modo",
                "comida_inicio",
                "comida_fin",
                "comida_duracion_min",
                "comida_tolerancia_min",
            ):
                assert expected_col in cols, f"Falta columna {expected_col} en horarios"
            print("OK 1: Migración idempotente de columnas comida_* en horarios")

            # 2. Validaciones 400 en POST /api/schedules
            lv_blocks = [
                {"dia_semana": d, "hora_entrada": "08:00", "hora_salida": "17:00"}
                for d in (1, 2, 3, 4, 5)
            ]
            r_bad_blk = client.post(
                "/api/schedules",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc_id,
                    "nombre": "Comida Invalida Bloque",
                    "tolerancia_min": 10,
                    "comida_activa": True,
                    "comida_modo": "bloque",
                    "comida_inicio": "15:00",
                    "comida_fin": "14:00",
                    "comida_tolerancia_min": 10,
                    "bloques": lv_blocks,
                },
                headers=headers,
            )
            assert r_bad_blk.status_code == 400, f"Debió rechazar bloque invertido: {r_bad_blk.text}"

            r_bad_dur = client.post(
                "/api/schedules",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc_id,
                    "nombre": "Comida Invalida Duracion",
                    "tolerancia_min": 10,
                    "comida_activa": True,
                    "comida_modo": "duracion",
                    "comida_duracion_min": 5,
                    "comida_tolerancia_min": 10,
                    "bloques": lv_blocks,
                },
                headers=headers,
            )
            assert r_bad_dur.status_code == 400, f"Debió rechazar duración < 15: {r_bad_dur.text}"
            print("OK 2: Validaciones 400 de comida en /api/schedules")

            # 3. Crear 3 horarios:
            # A) Administrativo (sin comida)
            r_sch_admin = client.post(
                "/api/schedules",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc_id,
                    "nombre": "Administrativo Sin Comida",
                    "tolerancia_min": 10,
                    "comida_activa": False,
                    "bloques": lv_blocks,
                },
                headers=headers,
            )
            assert r_sch_admin.status_code == 200, r_sch_admin.text
            sch_admin = r_sch_admin.json()["schedule"]
            assert sch_admin["comida_activa"] is False
            assert sch_admin["horas_semanales"] == 45.0

            # B) Operativo por duración (60 min + 10 min tolerancia)
            r_sch_dur = client.post(
                "/api/schedules",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc_id,
                    "nombre": "Operativo Comida Flexible",
                    "tolerancia_min": 10,
                    "comida_activa": True,
                    "comida_modo": "duracion",
                    "comida_duracion_min": 60,
                    "comida_tolerancia_min": 10,
                    "bloques": lv_blocks,
                },
                headers=headers,
            )
            assert r_sch_dur.status_code == 200, r_sch_dur.text
            sch_dur = r_sch_dur.json()["schedule"]
            assert sch_dur["comida_activa"] is True
            assert sch_dur["comida_modo"] == "duracion"
            assert sch_dur["comida_duracion_min"] == 60
            assert sch_dur["horas_semanales"] == 40.0, f"Esperaba 40.0h netas, got {sch_dur['horas_semanales']}"

            # C) Producción por bloque fijo (14:00-15:00 + 10 min tol) con sábado corto 08:00-13:00
            prod_blocks = lv_blocks + [{"dia_semana": 6, "hora_entrada": "08:00", "hora_salida": "13:00"}]
            r_sch_blk = client.post(
                "/api/schedules",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc_id,
                    "nombre": "Producción Bloque Comida",
                    "tolerancia_min": 10,
                    "comida_activa": True,
                    "comida_modo": "bloque",
                    "comida_inicio": "14:00",
                    "comida_fin": "15:00",
                    "comida_tolerancia_min": 10,
                    "bloques": prod_blocks,
                },
                headers=headers,
            )
            assert r_sch_blk.status_code == 200, r_sch_blk.text
            sch_blk = r_sch_blk.json()["schedule"]
            assert sch_blk["comida_activa"] is True
            assert sch_blk["comida_modo"] == "bloque"
            assert sch_blk["comida_duracion_min"] == 60
            # Lun-Vie 8h netas (40h) + Sáb 5h (sin comida) = 45.0h
            assert sch_blk["horas_semanales"] == 45.0, f"Esperaba 45.0h netas, got {sch_blk['horas_semanales']}"
            print("OK 3: Creación de horarios sin comida, por duración y por bloque fijo")

            # 4. Crear áreas y empleados
            for code, name, sch_id in (
                ("ADM", "Administrativo", sch_admin["id"]),
                ("OPR", "Operativo", sch_dur["id"]),
                ("PRD", "Producción", sch_blk["id"]),
            ):
                r_a = client.post(
                    "/api/areas",
                    json={
                        "empresa_id": emp_id,
                        "sucursal_id": suc_id,
                        "codigo": f"AREA-{code}",
                        "nombre": name,
                        "horario_id": sch_id,
                    },
                    headers=headers,
                )
                assert r_a.status_code == 200, r_a.text

            for emp_code, emp_name, area_n in (
                ("201", "Ana Admin", "Administrativo"),
                ("202", "Luis Operativo", "Operativo"),
                ("203", "Carlos Producción", "Producción"),
            ):
                r_e = client.post(
                    "/api/employees",
                    json={
                        "empresa_id": emp_id,
                        "sucursal_id": suc_id,
                        "codigo_empleado": emp_code,
                        "codigo_contpaqi": emp_code,
                        "nombre": emp_name,
                        "area_nombre": area_n,
                        "horario_mode": "area",
                    },
                    headers=headers,
                )
                assert r_e.status_code == 200, r_e.text

            def push(emp_code, ts_iso, nombre):
                res = db.record_checkin(
                    serial_no=None,
                    emp_no=emp_code,
                    nombre=nombre,
                    tipo_evento="AccessControllerEvent",
                    sub_event_type=75,
                    fecha_hora=ts_iso,
                    reloj_nombre="Reloj Planta",
                    empresa_id=emp_id,
                    sucursal_id=suc_id,
                    reloj_id=1,
                )
                assert res["inserted"] and not res["es_rebote"], f"Checkin failed: {res}"

            # --- Empleado 201 (Administrativo sin comida) ---
            # Lunes 2026-10-05: 2 checadas 08:00 y 17:00 -> 9.0h, 0 incidencias
            push("201", "2026-10-05T08:00:00-06:00", "Ana Admin")
            push("201", "2026-10-05T17:00:00-06:00", "Ana Admin")

            # --- Empleado 202 (Operativo comida por duración 60m + 10m tol) ---
            # Lun 2026-10-05: Comida tarde pero de 60m (14:30-15:30) -> 8.0h, 0 retardos, 0 incidencias
            for t in ("08:00:00", "14:30:00", "15:30:00", "17:00:00"):
                push("202", f"2026-10-05T{t}-06:00", "Luis Operativo")

            # Mar 2026-10-06: Comida dentro de tolerancia (14:00-15:09 = 69m) -> 0 incidencias
            for t in ("08:00:00", "14:00:00", "15:09:00", "17:00:00"):
                push("202", f"2026-10-06T{t}-06:00", "Luis Operativo")

            # Mié 2026-10-07: Exceso de comida (14:00-15:25 = 85m -> +25m) -> EXCESO COMIDA, NO retardo
            for t in ("08:00:00", "14:00:00", "15:25:00", "17:00:00"):
                push("202", f"2026-10-07T{t}-06:00", "Luis Operativo")

            # Jue 2026-10-08: Sin registro de comida (solo 08:00 y 17:00) -> COMIDA SIN REGISTRO, NO retardo, NO extra
            for t in ("08:00:00", "17:00:00"):
                push("202", f"2026-10-08T{t}-06:00", "Luis Operativo")

            # Vie 2026-10-09: Comida incompleta (3 checadas: 08:00, 14:00, 17:00) -> COMIDA INCOMPLETA, es_incompleto=True
            for t in ("08:00:00", "14:00:00", "17:00:00"):
                push("202", f"2026-10-09T{t}-06:00", "Luis Operativo")

            # --- Empleado 203 (Producción bloque 14:00-15:00 + Sábado corto 08:00-13:00) ---
            # Lun 2026-10-05: Con horas extra (08:00, 14:00, 15:00, 18:30) -> 9.5h trab vs 8.0h netas = 1.5h extra
            for t in ("08:00:00", "14:00:00", "15:00:00", "18:30:00"):
                push("203", f"2026-10-05T{t}-06:00", "Carlos Producción")

            # Sáb 2026-10-10: Medio día 08:00-13:00 (2 checadas) -> NO exige comida, 0 incidencias
            for t in ("08:00:00", "13:00:00"):
                push("203", f"2026-10-10T{t}-06:00", "Carlos Producción")

            # 5. Verificar list_checadas() para 202 el lunes y miércoles
            live = db.list_checadas(limit=100, empresa_id=emp_id, sucursal_id=suc_id)
            mon_out = next(r for r in live if r["codigo_empleado"] == "202" and r["fecha_hora_display"] == "2026-10-05 14:30:00")
            mon_in = next(r for r in live if r["codigo_empleado"] == "202" and r["fecha_hora_display"] == "2026-10-05 15:30:00")
            wed_in = next(r for r in live if r["codigo_empleado"] == "202" and r["fecha_hora_display"] == "2026-10-07 15:25:00")
            assert mon_out["estatus_prenomina"] == "SALIDA COMIDA", mon_out
            assert mon_in["estatus_prenomina"] == "REGRESO COMIDA", mon_in
            assert wed_in["estatus_prenomina"] == "EXCESO COMIDA (+25 min)", wed_in
            print("OK 4: Etiquetas de checada de comida en Bitácora")

            # 6. Verificar Reporte Pre-Nómina
            rep = db.get_report_dataset(
                report_type="empleados",
                start_date="2026-10-05",
                end_date="2026-10-10",
                empresa_id=emp_id,
                sucursal_id=suc_id,
            )
            by_code = {r["codigo_empleado"]: r for r in rep["data"]}
            r201 = by_code["201"]
            r202 = by_code["202"]
            r203 = by_code["203"]

            # 201 Administrativo
            d201 = {d["fecha"]: d for d in r201["dias_detalle"]}
            assert d201["2026-10-05"]["horas"] == 9.0
            assert d201["2026-10-05"]["comida_activa"] is False
            assert d201["2026-10-05"]["es_incidencia_comida"] is False
            assert r201["incidencias_comida"] == 0

            # 202 Operativo
            d202 = {d["fecha"]: d for d in r202["dias_detalle"]}
            assert r202["retardos"] == 0, f"Exceso de comida NO debe contar como retardo: {r202['retardos']}"
            assert r202["incidencias_comida"] == 3, f"Mié exceso + Jue sin reg + Vie incompleta = 3, got {r202['incidencias_comida']}"
            assert d202["2026-10-05"]["horas"] == 8.0 and not d202["2026-10-05"]["es_incidencia_comida"]
            assert d202["2026-10-05"]["comida_salida"] == "14:30:00" and d202["2026-10-05"]["comida_regreso"] == "15:30:00"
            assert not d202["2026-10-06"]["es_incidencia_comida"] and d202["2026-10-06"]["comida_minutos"] == 69
            assert d202["2026-10-07"]["es_incidencia_comida"] and d202["2026-10-07"]["comida_exceso_min"] == 25
            assert "EXCESO COMIDA (+25 min)" in d202["2026-10-07"]["tipos_incidencia"]
            assert not d202["2026-10-07"]["es_retardo"]
            assert d202["2026-10-08"]["comida_estatus"] == "COMIDA SIN REGISTRO" and d202["2026-10-08"]["es_incidencia_comida"]
            assert d202["2026-10-09"]["comida_estatus"] == "COMIDA INCOMPLETA" and d202["2026-10-09"]["es_incompleto"]

            # 203 Producción
            d203 = {d["fecha"]: d for d in r203["dias_detalle"]}
            assert d203["2026-10-05"]["horas"] == 9.5
            assert d203["2026-10-10"]["horas"] == 5.0 and not d203["2026-10-10"]["es_incidencia_comida"]
            assert d203["2026-10-10"]["comida_activa"] is False
            print("OK 5: Pre-Nómina con descuento de comida, tolerancias, día corto y separación de retardos")

            # 7. Verificar CONTPAQi (.txt): 202 no debe emitir retardo por exceso de comida; 203 debe emitir 1.50h extra
            txt = db.generate_contpaqi_txt(
                empresa_id=emp_id,
                sucursal_id=suc_id,
                start_date="2026-10-05",
                end_date="2026-10-10",
            )
            lines = txt.splitlines()
            # 202 no tuvo faltas (solo 5-9 en Lun-Vie asistió todos los días) ni retardos de entrada ni extras >= 0.5h
            assert not any(ln.startswith("E") and "202" in ln[:20] for ln in lines), f"202 no debió emitir incidencias CONTPAQi: {lines}"
            idx_203 = next(i for i, ln in enumerate(lines) if ln.startswith("E") and "203" in ln[:20])
            det_203 = [ln for ln in lines[idx_203 + 1 :] if ln.startswith("D")]
            mon_extra_203 = [ln for ln in det_203 if "Horas extras dobles" in ln and "05/10/2026" in ln]
            assert len(mon_extra_203) == 1 and "1.50" in mon_extra_203[0], f"203 debió emitir 1.50h extra: {det_203}"
            print("OK 6: Exportación CONTPAQi respeta separación de comida y horas netas para extras")

            # 8. Verificar switch de horario predeterminado por sucursal
            r_set_def = client.post(f"/api/schedules/{sch_dur['id']}/set-default", headers=headers)
            assert r_set_def.status_code == 200, r_set_def.text
            assert r_set_def.json()["schedule"]["es_predeterminado"] is True

            scheds_now = client.get(f"/api/schedules?empresa_id={emp_id}&sucursal_id={suc_id}", headers=headers).json()["schedules"]
            defaults_now = [s for s in scheds_now if s["es_predeterminado"]]
            assert len(defaults_now) == 1 and defaults_now[0]["id"] == sch_dur["id"], defaults_now

            # Resolver debe usar el horario marcado como predeterminado
            conn = db.get_conn()
            resolver = db.build_schedule_resolver(conn, emp_id, suc_id)
            assert resolver["default_schedule_by_branch"][suc_id] == sch_dur["id"]
            conn.close()

            # Crear otro horario con es_predeterminado=True lo vuelve único predeterminado, y al eliminarlo se reasigna
            r_new_def = client.post(
                "/api/schedules",
                json={
                    "empresa_id": emp_id,
                    "sucursal_id": suc_id,
                    "nombre": "Turno Nuevo Default",
                    "tolerancia_min": 5,
                    "es_predeterminado": True,
                    "bloques": lv_blocks,
                },
                headers=headers,
            )
            assert r_new_def.status_code == 200, r_new_def.text
            new_def_id = r_new_def.json()["schedule"]["id"]
            scheds_after_create = client.get(f"/api/schedules?empresa_id={emp_id}&sucursal_id={suc_id}", headers=headers).json()["schedules"]
            defaults_after_create = [s["id"] for s in scheds_after_create if s["es_predeterminado"]]
            assert defaults_after_create == [new_def_id], defaults_after_create

            r_del_def = client.delete(f"/api/schedules/{new_def_id}", headers=headers)
            assert r_del_def.status_code == 200, r_del_def.text
            scheds_after_del = client.get(f"/api/schedules?empresa_id={emp_id}&sucursal_id={suc_id}", headers=headers).json()["schedules"]
            assert sum(1 for s in scheds_after_del if s["es_predeterminado"]) == 1, scheds_after_del
            print("OK 7: Horario predeterminado único por sucursal, endpoint /set-default y promoción al eliminar")

            print("\n=== TODAS LAS PRUEBAS DE HORARIO DE COMIDA Y PREDETERMINADO PASARON (100%) ===")
        finally:
            db.DB_FILE = orig_db_file


if __name__ == "__main__":
    run_tests()
