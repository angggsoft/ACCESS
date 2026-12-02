"""Horarios flexibles multi-bloque, áreas, jerarquía organizacional y reglas."""

import os
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, HTTPException

import core.database as db
from routers.common import _enrich_area, require_rh_active

router = APIRouter(tags=["Schedules & Areas"])

# --- HORARIOS FLEXIBLES MULTI-BLOQUE ---

@router.get("/api/schedules")
async def api_get_schedules(
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    include_custom: bool = False,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=(sucursal_id == 0)
    )
    if not emp_id:
        return {"status": "success", "schedules": []}
    schedules = db.get_schedules_for_branch(emp_id, suc_id, include_custom=include_custom)
    return {"status": "success", "schedules": schedules}


@router.post("/api/schedules")
async def api_save_schedule(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    req_emp_id = payload.get("empresa_id")
    req_suc_id = payload.get("sucursal_id")
    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, req_suc_id)
    if not emp_id or not suc_id:
        raise HTTPException(status_code=400, detail="Selecciona una empresa y sucursal válidas.")

    res = db.save_schedule(emp_id, suc_id, payload)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo guardar el horario."))
    return {
        "ok": True,
        "status": "success",
        "schedule": res["schedule"],
        "message": f"Horario '{res['schedule']['nombre']}' guardado correctamente."
    }


@router.post("/api/schedules/{schedule_id}/set-default")
async def api_set_default_schedule(
    schedule_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    conn = db.get_conn()
    row = conn.execute("SELECT empresa_id FROM horarios WHERE id = ?", (schedule_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Horario no encontrado.")
    if not db.user_has_company_access(user["id"], row["empresa_id"]):
        raise HTTPException(status_code=403, detail="Sin permiso para modificar este horario.")

    res = db.set_default_schedule(schedule_id, row["empresa_id"])
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo establecer como predeterminado."))
    sched = res["schedule"]
    return {
        "ok": True,
        "status": "success",
        "schedule": sched,
        "message": f"'{sched['nombre']}' ahora es el horario predeterminado de la sucursal."
    }


@router.delete("/api/schedules/{schedule_id}")
async def api_delete_schedule(
    schedule_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    conn = db.get_conn()
    row = conn.execute("SELECT empresa_id FROM horarios WHERE id = ?", (schedule_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Horario no encontrado.")
    if not db.user_has_company_access(user["id"], row["empresa_id"]):
        raise HTTPException(status_code=403, detail="Sin permiso para eliminar este horario.")

    res = db.delete_schedule(schedule_id, row["empresa_id"])
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo eliminar el horario."))
    unlinked = res.get("unlinked_employees", 0)
    msg = (
        f"Horario eliminado. {unlinked} colaborador(es) pasaron a heredar el horario de su área."
        if unlinked > 0
        else "Horario eliminado correctamente."
    )
    return {"ok": True, "status": "success", "unlinked_employees": unlinked, "message": msg}


# --- ÁREAS Y TURNOS ---

@router.get("/api/areas")
async def api_get_areas(
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=(sucursal_id == 0)
    )
    conn = db.get_conn()
    branch_rows = conn.execute("SELECT id, nombre FROM sucursales WHERE empresa_id = ?", (emp_id,)).fetchall()
    branches_map = {int(b["id"]): b["nombre"] for b in branch_rows}
    conds = ["empresa_id = ?"]
    params = [emp_id]
    if suc_id:
        conds.append("sucursal_id = ?")
        params.append(suc_id)
    default_tol = int(db.get_setting("tolerancia_minutos", 10, user_id=user["id"]) or 10)
    resolver = db.build_schedule_resolver(conn, emp_id, suc_id, default_tol=default_tol)
    areas = [_enrich_area(r, conn, resolver, branches_map) for r in conn.execute(f"SELECT * FROM areas WHERE {' AND '.join(conds)} ORDER BY id ASC", tuple(params)).fetchall()]
    conn.close()
    return {"status": "success", "areas": areas}


def _parse_optional_int_id(raw_val: Any, label: str) -> Optional[int]:
    if raw_val in (None, "", "null", "None"):
        return None
    try:
        parsed = int(raw_val)
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail=f"{label} inválido.")
    return parsed if parsed > 0 else None


@router.post("/api/areas")
async def api_create_area(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    req_emp_id = payload.get("empresa_id")
    req_suc_id = payload.get("sucursal_id")
    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, req_suc_id)

    area_id = payload.get("id")
    codigo = (payload.get("codigo") or "").strip().upper() or f"AREA-{os.urandom(2).hex().upper()}"
    nombre = (payload.get("nombre") or "").strip()
    responsable = (payload.get("responsable") or "Por asignar").strip()
    responsable_empleado_id = _parse_optional_int_id(payload.get("responsable_empleado_id"), "ID de jefe de área")
    area_padre_id = _parse_optional_int_id(payload.get("area_padre_id"), "ID de área superior")
    turno = (payload.get("turno") or "Matutino").strip()
    prefijo_id = str(payload.get("prefijo_id") or "").strip()
    ubicacion = (payload.get("reloj_asignado") or payload.get("ubicacion") or "Sucursal Activa").strip()

    if not nombre:
        raise HTTPException(status_code=400, detail="El nombre del área es obligatorio.")

    conn = db.get_conn()
    try:
        cur = conn.cursor()
        old_row = None
        if area_id:
            old_row = cur.execute(
                "SELECT id, nombre, sucursal_id, horario_id FROM areas WHERE id = ? AND empresa_id = ?",
                (int(area_id), emp_id)
            ).fetchone()
            if not old_row:
                raise HTTPException(status_code=404, detail="Área no encontrada.")

        if responsable_empleado_id is not None:
            mgr_row = cur.execute(
                "SELECT id, nombre FROM empleados WHERE id = ? AND empresa_id = ?",
                (responsable_empleado_id, emp_id)
            ).fetchone()
            if not mgr_row:
                raise HTTPException(status_code=400, detail="El jefe seleccionado no pertenece a esta empresa.")
            responsable = (mgr_row["nombre"] or "").strip() or "Por asignar"

        target_branch_for_parent = int(old_row["sucursal_id"]) if (old_row and old_row["sucursal_id"]) else int(suc_id or 1)
        ok_parent, parent_err = db.validate_area_parent(
            conn,
            emp_id,
            int(area_id) if area_id else None,
            area_padre_id,
            target_sucursal_id=target_branch_for_parent
        )
        if not ok_parent:
            raise HTTPException(status_code=400, detail=parent_err)

        raw_hid = payload.get("horario_id")
        has_inline_schedule = bool(
            raw_hid == "__simple__"
            or (payload.get("horario") is not None and str(payload.get("horario")).strip() != "")
            or (payload.get("hora_entrada") is not None and str(payload.get("hora_entrada")).strip() != "")
        )
        use_template = raw_hid not in (None, "", "__simple__", "null")

        if use_template:
            try:
                target_hid_int = int(raw_hid)
            except (ValueError, TypeError):
                raise HTTPException(status_code=400, detail="ID de horario inválido.")
            sched = db.get_schedule_by_id(target_hid_int, emp_id, conn=conn)
            if not sched:
                raise HTTPException(status_code=400, detail="El horario seleccionado no existe en esta empresa.")
            horario_id = int(sched["id"])
            horario = sched["resumen_corto"]
            dias_laborales = sched["dias_laborales"]
            tolerancia_min = int(sched["tolerancia_min"])
        elif not has_inline_schedule:
            target_suc = suc_id or (old_row["sucursal_id"] if old_row else 1) or 1
            default_hid = db.get_default_schedule_id_for_branch(conn, emp_id, target_suc)
            sched = db.get_schedule_by_id(default_hid, emp_id, conn=conn)
            horario_id = int(sched["id"])
            horario = sched["resumen_corto"]
            dias_laborales = sched["dias_laborales"]
            tolerancia_min = int(sched["tolerancia_min"])
        else:
            hora_in = (payload.get("hora_entrada") or "08:00").strip()
            hora_out = (payload.get("hora_salida") or "17:00").strip()
            horario_raw = payload.get("horario") or f"{hora_in} - {hora_out}"
            tolerancia_min = max(0, int(payload.get("tolerancia_min", 10)))
            dias_raw = str(payload.get("dias_laborales") or "1,2,3,4,5").strip()
            t_ent, t_sal = db.parse_horario(horario_raw)
            if not t_ent or not t_sal or t_ent >= t_sal:
                raise HTTPException(
                    status_code=400,
                    detail="El horario rápido debe tener formato HH:MM - HH:MM con entrada menor a salida."
                )
            dias_list = sorted({
                int(x.strip()) for x in dias_raw.split(",")
                if x.strip().isdigit() and 1 <= int(x.strip()) <= 7
            }) or [1, 2, 3, 4, 5]
            simple_blocks = [
                {
                    "dia_semana": d_num,
                    "hora_entrada": t_ent.strftime("%H:%M"),
                    "hora_salida": t_sal.strftime("%H:%M")
                }
                for d_num in dias_list
            ]
            target_edit_hid = None
            if old_row and old_row["horario_id"]:
                other_cnt = cur.execute(
                    "SELECT COUNT(*) as c FROM areas WHERE empresa_id = ? AND horario_id = ? AND id != ?",
                    (emp_id, int(old_row["horario_id"]), int(area_id))
                ).fetchone()["c"]
                if int(other_cnt) == 0:
                    target_edit_hid = int(old_row["horario_id"])

            save_res = db.save_schedule(
                emp_id,
                suc_id or (old_row["sucursal_id"] if old_row else 1),
                {
                    "id": target_edit_hid,
                    "nombre": f"{turno} — {nombre}",
                    "descripcion": f"Horario base de {nombre}",
                    "tolerancia_min": tolerancia_min,
                    "es_plantilla": 1,
                    "bloques": simple_blocks
                },
                conn=conn
            )
            if not save_res.get("ok"):
                raise HTTPException(status_code=400, detail=save_res.get("error", "No se pudo guardar el horario del área."))
            horario_id = int(save_res["id"])
            horario = save_res["schedule"]["resumen_corto"]
            dias_laborales = save_res["schedule"]["dias_laborales"]

        if area_id and old_row:
            cur.execute("""
                UPDATE areas
                SET codigo = ?, nombre = ?, responsable = ?, responsable_empleado_id = ?, area_padre_id = ?, turno = ?, horario = ?, tolerancia_min = ?, dias_laborales = ?, prefijo_id = ?, horario_id = ?, ubicacion = ?
                WHERE id = ? AND empresa_id = ?
            """, (codigo, nombre, responsable, responsable_empleado_id, area_padre_id, turno, horario, tolerancia_min, dias_laborales, prefijo_id, horario_id, ubicacion, int(area_id), emp_id))

            old_nombre = (old_row["nombre"] or "").strip()
            target_suc = old_row["sucursal_id"] or suc_id
            if old_nombre and old_nombre != nombre:
                cur.execute("""
                    UPDATE empleados SET area_nombre = ?
                    WHERE empresa_id = ? AND sucursal_id = ? AND area_nombre = ?
                """, (nombre, emp_id, target_suc, old_nombre))
                cur.execute("""
                    UPDATE checadas SET area = ?
                    WHERE empresa_id = ? AND area = ?
                      AND codigo_empleado IN (
                          SELECT codigo_empleado FROM empleados
                          WHERE empresa_id = ? AND sucursal_id = ? AND area_nombre = ?
                      )
                """, (nombre, emp_id, old_nombre, emp_id, target_suc, nombre))
                cur.execute("""
                    UPDATE relojes SET area_asignada = ?
                    WHERE empresa_id = ? AND sucursal_id = ? AND area_asignada = ?
                """, (nombre, emp_id, target_suc, old_nombre))
        else:
            cur.execute("""
                INSERT INTO areas (empresa_id, sucursal_id, codigo, nombre, responsable, responsable_empleado_id, area_padre_id, turno, horario, tolerancia_min, dias_laborales, prefijo_id, horario_id, ubicacion)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (emp_id, suc_id, codigo, nombre, responsable, responsable_empleado_id, area_padre_id, turno, horario, tolerancia_min, dias_laborales, prefijo_id, horario_id, ubicacion))
        conn.commit()
    except HTTPException:
        conn._conn.rollback()
        raise
    except Exception:
        conn._conn.rollback()
        raise
    finally:
        conn.close()
    return {"ok": True, "status": "success", "message": f"Área '{nombre}' guardada correctamente."}


@router.patch("/api/areas/{area_id}/hierarchy")
async def api_update_area_hierarchy(
    area_id: int,
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    conn = db.get_conn()
    try:
        area_row = conn.execute(
            "SELECT id, empresa_id, sucursal_id, nombre, responsable, responsable_empleado_id, area_padre_id FROM areas WHERE id = ?",
            (int(area_id),)
        ).fetchone()
        if not area_row:
            raise HTTPException(status_code=404, detail="Área no encontrada.")
        emp_id = int(area_row["empresa_id"] or 1)
        if not db.user_has_company_access(user["id"], emp_id):
            raise HTTPException(status_code=403, detail="Sin permiso para editar esta área.")

        responsable = area_row["responsable"] or "Por asignar"
        responsable_empleado_id = area_row["responsable_empleado_id"]
        if "responsable_empleado_id" in payload:
            responsable_empleado_id = _parse_optional_int_id(
                payload.get("responsable_empleado_id"),
                "ID de jefe de área"
            )
            if responsable_empleado_id is not None:
                mgr_row = conn.execute(
                    "SELECT id, nombre FROM empleados WHERE id = ? AND empresa_id = ?",
                    (responsable_empleado_id, emp_id)
                ).fetchone()
                if not mgr_row:
                    raise HTTPException(status_code=400, detail="El jefe seleccionado no pertenece a esta empresa.")
                responsable = (mgr_row["nombre"] or "").strip() or "Por asignar"
            else:
                responsable = "Por asignar"

        area_padre_id = area_row["area_padre_id"]
        if "area_padre_id" in payload:
            area_padre_id = _parse_optional_int_id(payload.get("area_padre_id"), "ID de área superior")
            ok_parent, parent_err = db.validate_area_parent(
                conn,
                emp_id,
                int(area_id),
                area_padre_id,
                target_sucursal_id=int(area_row["sucursal_id"] or 1)
            )
            if not ok_parent:
                raise HTTPException(status_code=400, detail=parent_err)

        conn.execute(
            """
            UPDATE areas
            SET responsable = ?, responsable_empleado_id = ?, area_padre_id = ?
            WHERE id = ? AND empresa_id = ?
            """,
            (responsable, responsable_empleado_id, area_padre_id, int(area_id), emp_id)
        )
        conn.commit()
    except HTTPException:
        conn._conn.rollback()
        raise
    except Exception:
        conn._conn.rollback()
        raise
    finally:
        conn.close()

    return {
        "ok": True,
        "status": "success",
        "message": "Jerarquía del área actualizada."
    }


@router.post("/api/areas/reapply-rules")
async def api_reapply_area_rules(
    payload: Dict[str, Any] = Body(default={}),
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Re-evalúa todos los empleados actuales de la sucursal activa aplicando la cascada
    de prefijos, reloj asignado y fallback de sucursal, propagando cambios a checadas.
    """
    req_emp_id = payload.get("empresa_id") if isinstance(payload, dict) and payload.get("empresa_id") is not None else empresa_id
    req_suc_id = payload.get("sucursal_id") if isinstance(payload, dict) and payload.get("sucursal_id") is not None else sucursal_id
    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, req_suc_id)
    res = db.reapply_area_rules_for_branch(empresa_id=emp_id, sucursal_id=suc_id)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudieron re-aplicar las reglas."))
    return {
        "ok": True,
        "status": "success",
        **res,
        "message": (
            f"Reglas aplicadas en sucursal: {res['updated_employees']} empleado(s) "
            f"y {res['updated_checkins']} checada(s) actualizados (de {res['total_employees']} colaboradores)."
        )
    }


@router.delete("/api/areas/{area_id}")
async def api_delete_area(
    area_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    conn = db.get_conn()
    area_row = conn.execute("SELECT empresa_id FROM areas WHERE id = ?", (area_id,)).fetchone()
    if not area_row or not db.user_has_company_access(user["id"], area_row["empresa_id"]):
        conn.close()
        raise HTTPException(status_code=403, detail="Sin permiso para eliminar esta área.")
    conn.execute(
        "UPDATE areas SET area_padre_id = NULL WHERE empresa_id = ? AND area_padre_id = ?",
        (int(area_row["empresa_id"]), int(area_id))
    )
    conn.execute("DELETE FROM areas WHERE id = ?", (area_id,))
    conn.commit()
    conn.close()
    return {"ok": True, "status": "success"}


