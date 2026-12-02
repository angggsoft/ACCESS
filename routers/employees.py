"""Catálogo de colaboradores, alta/edición, plantilla e importación masiva CSV."""

import csv
import io
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.responses import Response

import core.database as db
from routers.common import _enrich_empleado, require_rh_active

router = APIRouter(tags=["Employees"])

# --- EMPLEADOS (CATÁLOGO EN LA NUBE + AUTO-DESCUBRIMIENTO PUSH) ---

@router.get("/api/employees")
async def api_get_employees(
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    all_branches: bool = False,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    allow_all = bool(all_branches or (sucursal_id == 0))
    emp_id, suc_id = db.resolve_user_scope(
        user["id"], empresa_id, sucursal_id, allow_all_branches=allow_all
    )
    conn = db.get_conn()
    branch_rows = conn.execute("SELECT id, nombre FROM sucursales WHERE empresa_id = ?", (emp_id,)).fetchall()
    branches_map = {int(b["id"]): b["nombre"] for b in branch_rows}
    conds = ["empresa_id = ?"]
    params: list = [emp_id]
    if suc_id:
        conds.append("sucursal_id = ?")
        params.append(suc_id)
    default_tol = int(db.get_setting("tolerancia_minutos", 10, user_id=user["id"]) or 10)
    resolver = db.build_schedule_resolver(conn, emp_id, suc_id, default_tol=default_tol)
    rows = sorted(
        [
            _enrich_empleado(r, resolver, branches_map)
            for r in conn.execute(f"SELECT * FROM empleados WHERE {' AND '.join(conds)}", tuple(params)).fetchall()
        ],
        key=lambda e: db._natural_code_sort_key(e.get("codigo_empleado"))
    )
    conn.close()
    return {"status": "success", "employees": rows}


@router.post("/api/employees")
async def api_create_or_update_employee(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Registra o actualiza los datos de RH (Nombre, Sucursal Base, Área, Puesto, Turno y Horario)
    de un colaborador único dentro de la empresa. El enrolamiento biométrico se realiza en los relojes físicos.
    """
    req_emp_id = payload.get("empresa_id")
    req_suc_id = payload.get("sucursal_id")
    has_explicit_suc = req_suc_id not in (None, "", "null", 0, "0")
    emp_id, suc_id = db.resolve_user_scope(user["id"], req_emp_id, int(req_suc_id) if has_explicit_suc else None)

    emp_no = str(payload.get("codigo_empleado", "")).strip()
    if not emp_no:
        raise HTTPException(status_code=400, detail="El ID de reloj del colaborador es obligatorio.")

    codigo_contpaqi = str(payload.get("codigo_contpaqi") or "").strip()
    nombre = (payload.get("nombre") or "").strip() or f"Empleado #{emp_no}"
    area_nombre = (payload.get("area") or payload.get("area_nombre") or "General").strip()
    puesto = (payload.get("puesto") or "Colaborador").strip()
    pin = str(payload.get("pin") or "").strip()
    tiene_huella = 1 if payload.get("tiene_huella") else 0
    tiene_rostro = 1 if payload.get("tiene_rostro") else 0
    horario_mode = str(payload.get("horario_mode") or "").strip().lower()

    conn = db.get_conn()
    try:
        cur = conn.cursor()
        existing = cur.execute(
            "SELECT id, sucursal_id, horario_id, turno, reloj_asignado FROM empleados WHERE empresa_id = ? AND codigo_empleado = ?",
            (emp_id, emp_no)
        ).fetchone()

        if existing:
            target_suc_id = int(suc_id) if has_explicit_suc else int(existing["sucursal_id"] or suc_id or 1)
            reloj_asignado = (payload.get("reloj_asignado") or existing["reloj_asignado"] or "Sucursal Activa").strip()
        else:
            target_suc_id = int(suc_id or 1)
            reloj_asignado = (payload.get("reloj_asignado") or "Sucursal Activa").strip()

        old_horario_id = existing["horario_id"] if existing and "horario_id" in existing.keys() else None
        new_horario_id = old_horario_id
        turno_override = None

        if horario_mode == "area":
            new_horario_id = None
            area_row = cur.execute(
                "SELECT turno, horario, horario_id FROM areas WHERE empresa_id = ? AND sucursal_id = ? AND LOWER(TRIM(nombre)) = LOWER(TRIM(?)) LIMIT 1",
                (emp_id, target_suc_id, area_nombre)
            ).fetchone()
            if not area_row:
                area_row = cur.execute(
                    "SELECT turno, horario, horario_id FROM areas WHERE empresa_id = ? AND LOWER(TRIM(nombre)) = LOWER(TRIM(?)) LIMIT 1",
                    (emp_id, area_nombre)
                ).fetchone()
            if area_row:
                area_hid = area_row["horario_id"] if "horario_id" in area_row.keys() else None
                area_sched = db.get_schedule_by_id(int(area_hid), emp_id, conn=conn) if area_hid else None
                turno_override = (area_sched["nombre"] if area_sched else db.clean_turno_label(area_row["turno"])) or "Matutino"
        elif horario_mode == "plantilla":
            req_hid = payload.get("horario_id")
            if req_hid in (None, "", "null"):
                raise HTTPException(status_code=400, detail="Selecciona una plantilla de horario válida.")
            try:
                req_hid_int = int(req_hid)
            except (ValueError, TypeError):
                raise HTTPException(status_code=400, detail="ID de plantilla de horario inválido.")
            tpl = db.get_schedule_by_id(req_hid_int, emp_id, conn=conn)
            if not tpl:
                raise HTTPException(status_code=400, detail="La plantilla de horario seleccionada no existe en esta empresa.")
            new_horario_id = int(tpl["id"])
            turno_override = tpl["nombre"]
        elif horario_mode == "personalizado":
            raw_blocks = payload.get("horario_bloques") or []
            tol_in = payload.get("horario_tolerancia_min", 10)
            target_custom_id = None
            if old_horario_id:
                old_h = cur.execute(
                    "SELECT id, es_plantilla FROM horarios WHERE id = ? AND empresa_id = ?",
                    (int(old_horario_id), emp_id)
                ).fetchone()
                if old_h and int(old_h["es_plantilla"] if old_h["es_plantilla"] is not None else 1) == 0:
                    other_emp_cnt = cur.execute(
                        "SELECT COUNT(*) as c FROM empleados WHERE empresa_id = ? AND horario_id = ? AND codigo_empleado != ?",
                        (emp_id, int(old_horario_id), emp_no)
                    ).fetchone()["c"]
                    other_area_cnt = cur.execute(
                        "SELECT COUNT(*) as c FROM areas WHERE empresa_id = ? AND horario_id = ?",
                        (emp_id, int(old_horario_id))
                    ).fetchone()["c"]
                    if int(other_emp_cnt) == 0 and int(other_area_cnt) == 0:
                        target_custom_id = int(old_horario_id)

            save_res = db.save_schedule(
                emp_id,
                target_suc_id or 1,
                {
                    "id": target_custom_id,
                    "nombre": f"Personalizado — {nombre}",
                    "descripcion": f"Horario individual de #{emp_no}",
                    "tolerancia_min": tol_in,
                    "es_plantilla": 0,
                    "bloques": raw_blocks,
                    "comida_activa": payload.get("comida_activa", False),
                    "comida_modo": payload.get("comida_modo", "duracion"),
                    "comida_inicio": payload.get("comida_inicio", "14:00"),
                    "comida_fin": payload.get("comida_fin", "15:00"),
                    "comida_duracion_min": payload.get("comida_duracion_min", 60),
                    "comida_tolerancia_min": payload.get("comida_tolerancia_min", 10)
                },
                conn=conn
            )
            if not save_res.get("ok"):
                conn._conn.rollback()
                raise HTTPException(status_code=400, detail=save_res.get("error", "Horario personalizado inválido."))
            new_horario_id = int(save_res["id"])
            turno_override = "Personalizado"

        turno = db.clean_turno_label(
            turno_override
            or payload.get("turno")
            or (existing["turno"] if existing else None)
            or "Matutino"
        )

        if existing:
            cur.execute("""
                UPDATE empleados
                SET sucursal_id = ?, nombre = ?, codigo_contpaqi = ?, area_nombre = ?, puesto = ?, turno = ?, horario_id = ?, pin = ?,
                    tiene_huella = COALESCE(?, tiene_huella), tiene_rostro = COALESCE(?, tiene_rostro)
                WHERE id = ?
            """, (target_suc_id, nombre, codigo_contpaqi, area_nombre, puesto, turno, new_horario_id, pin, tiene_huella, tiene_rostro, existing["id"]))
            cur.execute("""
                UPDATE areas SET responsable = ?
                WHERE empresa_id = ? AND responsable_empleado_id = ?
            """, (nombre, emp_id, existing["id"]))
        else:
            cur.execute("""
                INSERT INTO empleados (
                    empresa_id, sucursal_id, codigo_empleado, codigo_contpaqi, nombre, area_nombre, puesto, turno, horario_id, pin,
                    tiene_huella, tiene_rostro, tiene_tarjeta, admin_ui, reloj_asignado, estado
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'ACTIVO')
            """, (emp_id, target_suc_id, emp_no, codigo_contpaqi, nombre, area_nombre, puesto, turno, new_horario_id, pin, tiene_huella, tiene_rostro, reloj_asignado))

        if old_horario_id and old_horario_id != new_horario_id:
            db.cleanup_orphan_custom_schedule(cur, old_horario_id, emp_id)

        cur.execute("""
            UPDATE checadas
            SET nombre = ?, area = ?
            WHERE empresa_id = ? AND codigo_empleado = ?
        """, (nombre, area_nombre, emp_id, emp_no))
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
        "sucursal_id": target_suc_id,
        "horario_id": new_horario_id,
        "message": f"Colaborador #{emp_no} ({nombre}) guardado en el catálogo de la empresa."
    }


@router.get("/api/employees/template-csv")
async def api_employees_template_csv(
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    all_branches: bool = False,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Genera y descarga la plantilla CSV con BOM UTF-8 (utf-8-sig) pre-llenada con los
    empleados de la empresa (o filtrados por sucursal base).
    """
    allow_all = bool(all_branches or (sucursal_id == 0))
    emp_id, suc_id = db.resolve_user_scope(user["id"], empresa_id, sucursal_id, allow_all_branches=allow_all)
    conn = db.get_conn()
    branch_rows = conn.execute("SELECT id, nombre FROM sucursales WHERE empresa_id = ?", (emp_id,)).fetchall()
    branches_map = {int(b["id"]): b["nombre"] for b in branch_rows}

    conds = ["empresa_id = ?"]
    params: list = [emp_id]
    if suc_id:
        conds.append("sucursal_id = ?")
        params.append(suc_id)
    rows = sorted(
        conn.execute(
            f"""
            SELECT sucursal_id, codigo_empleado, nombre, codigo_contpaqi, area_nombre, puesto, turno, horario_id
            FROM empleados
            WHERE {' AND '.join(conds)}
            """,
            tuple(params)
        ).fetchall(),
        key=lambda r: db._natural_code_sort_key(r["codigo_empleado"])
    )
    tpl_rows = conn.execute(
        "SELECT id, nombre FROM horarios WHERE empresa_id = ? AND COALESCE(es_plantilla, 1) = 1",
        (emp_id,)
    ).fetchall()
    tpl_map = {int(t["id"]): t["nombre"] for t in tpl_rows}
    conn.close()

    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(["codigo_empleado", "nombre", "codigo_contpaqi", "area_nombre", "puesto", "turno", "horario_nombre", "sucursal_base"])
    for r in rows:
        hid = r["horario_id"] if "horario_id" in r.keys() else None
        h_name = tpl_map.get(int(hid), "") if hid is not None else ""
        b_name = branches_map.get(int(r["sucursal_id"] or 0), "")
        writer.writerow([
            str(r["codigo_empleado"] or "").strip(),
            str(r["nombre"] or "").strip(),
            str(r["codigo_contpaqi"] or "").strip(),
            str(r["area_nombre"] or "").strip(),
            str(r["puesto"] or "").strip(),
            str(r["turno"] or "").strip(),
            str(h_name or "").strip(),
            str(b_name or "").strip(),
        ])

    csv_bytes = buf.getvalue().encode("utf-8-sig")
    filename = f"plantilla_empleados_{'empresa_' + str(emp_id) if not suc_id else 'sucursal_' + str(suc_id)}.csv"
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


def _decode_csv_text(raw_bytes: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw_bytes.decode(enc).lstrip("\ufeff")
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("utf-8", errors="replace").lstrip("\ufeff")


def _parse_employees_csv_text(csv_text: str) -> list:
    lines = [ln for ln in csv_text.splitlines() if ln.strip()]
    if not lines:
        return []
    header_line = lines[0]
    delimiter = ";" if header_line.count(";") > header_line.count(",") else ","
    reader = csv.DictReader(io.StringIO(csv_text), delimiter=delimiter)
    if not reader.fieldnames:
        return []

    alias_map = {
        "codigo": "codigo_empleado",
        "id": "codigo_empleado",
        "id_reloj": "codigo_empleado",
        "area": "area_nombre",
        "contpaqi": "codigo_contpaqi",
        "horario": "horario_nombre"
    }
    normalized_rows = []
    for raw_row in reader:
        norm: Dict[str, Any] = {}
        for k, v in raw_row.items():
            if k is None:
                continue
            clean_k = str(k).strip().lower().lstrip("\ufeff")
            norm[clean_k] = v.strip() if isinstance(v, str) else v
        for alias_k, target_k in alias_map.items():
            if target_k not in norm and alias_k in norm:
                norm[target_k] = norm[alias_k]
        if any(str(val or "").strip() for val in norm.values()):
            normalized_rows.append(norm)
    return normalized_rows


@router.post("/api/employees/import-csv")
async def api_employees_import_csv(
    request: Request,
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Importa/actualiza colaboradores desde un archivo CSV (multipart/form-data o contenido texto),
    detectando automáticamente delimitador ',' o ';' y propagando nombre y área hacia checadas.
    """
    content_type = (request.headers.get("content-type") or "").lower()
    req_emp_id: Optional[Any] = empresa_id
    req_suc_id: Optional[Any] = sucursal_id
    csv_text = ""

    if "multipart/form-data" in content_type:
        form = await request.form()
        if req_emp_id is None and form.get("empresa_id"):
            req_emp_id = form.get("empresa_id")
        if req_suc_id is None and form.get("sucursal_id"):
            req_suc_id = form.get("sucursal_id")

        file_field = form.get("file")
        if file_field is None:
            for _, v in form.items():
                if hasattr(v, "read"):
                    file_field = v
                    break
        if file_field is not None and hasattr(file_field, "read"):
            raw_bytes = await file_field.read()
            csv_text = _decode_csv_text(raw_bytes)
        elif isinstance(form.get("csv_content"), str):
            csv_text = str(form.get("csv_content")).lstrip("\ufeff")
    elif "application/json" in content_type:
        payload = await request.json()
        if isinstance(payload, dict):
            req_emp_id = req_emp_id if req_emp_id is not None else payload.get("empresa_id")
            req_suc_id = req_suc_id if req_suc_id is not None else payload.get("sucursal_id")
            csv_text = str(payload.get("csv_content") or payload.get("csv") or "").lstrip("\ufeff")
    else:
        raw_bytes = await request.body()
        csv_text = _decode_csv_text(raw_bytes)

    if not csv_text.strip():
        raise HTTPException(status_code=400, detail="El archivo o contenido CSV está vacío.")

    parsed_rows = _parse_employees_csv_text(csv_text)
    if not parsed_rows or not any("codigo_empleado" in r for r in parsed_rows):
        raise HTTPException(
            status_code=400,
            detail="Formato CSV inválido. Asegúrate de conservar la columna 'codigo_empleado'."
        )

    parsed_suc_id = int(req_suc_id) if req_suc_id not in (None, "", "null") else None
    emp_id, suc_id = db.resolve_user_scope(
        user["id"],
        int(req_emp_id) if req_emp_id not in (None, "", "null") else None,
        parsed_suc_id,
        allow_all_branches=(parsed_suc_id == 0)
    )
    res = db.import_employees_from_csv_rows(emp_id, suc_id, parsed_rows)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "No se pudo importar el CSV."))

    return {
        "ok": True,
        "status": "success",
        **res,
        "message": (
            f"Importación completada: {res['updated_employees']} actualizado(s), "
            f"{res['created_employees']} creado(s) y {res['updated_checkins']} checada(s) sincronizadas."
        )
    }


@router.delete("/api/employees/{emp_no}")
async def api_delete_employee(
    emp_no: str,
    empresa_id: Optional[int] = None,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    emp_id, _ = db.resolve_user_scope(user["id"], empresa_id, sucursal_id, allow_all_branches=True)
    conn = db.get_conn()
    cur = conn.cursor()
    row = cur.execute(
        "SELECT id, horario_id FROM empleados WHERE empresa_id = ? AND codigo_empleado = ?",
        (emp_id, str(emp_no))
    ).fetchone()
    old_hid = row["horario_id"] if row and "horario_id" in row.keys() else None
    if row:
        cur.execute(
            """
            UPDATE areas
            SET responsable_empleado_id = NULL, responsable = 'Por asignar'
            WHERE empresa_id = ? AND responsable_empleado_id = ?
            """,
            (emp_id, int(row["id"]))
        )
    cur.execute(
        "DELETE FROM empleados WHERE empresa_id = ? AND codigo_empleado = ?",
        (emp_id, str(emp_no))
    )
    if old_hid:
        db.cleanup_orphan_custom_schedule(cur, old_hid, emp_id)
    conn.commit()
    conn.close()
    return {"ok": True, "status": "success"}


