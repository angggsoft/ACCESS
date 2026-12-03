"""Gestión de empresas multi-tenant, invitaciones TOTP, organigrama y sucursales."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request

import core.database as db
from routers.common import enforce_rate_limit, require_rh_active

router = APIRouter(tags=["Companies & Branches"])

@router.get("/api/companies")
async def api_list_companies(user: Dict[str, Any] = Depends(require_rh_active)):
    companies = db.get_user_companies(user["id"])
    return {"status": "success", "companies": companies}


@router.post("/api/companies")
async def api_create_company(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    nombre = (payload.get("nombre") or "").strip()
    rfc = (payload.get("rfc") or "").strip()
    industria = (payload.get("industria") or "General").strip()
    sucursal_inicial = (payload.get("sucursal_inicial") or "Sucursal Matriz").strip()

    if not nombre:
        raise HTTPException(status_code=400, detail="El nombre o razón social de la empresa es obligatorio.")

    # Validar límite de empresas según su suscripción
    current_companies = db.get_user_companies(user["id"])
    max_emp = (user.get("subscription") or {}).get("max_empresas", 5)
    if len(current_companies) >= max_emp:
        raise HTTPException(
            status_code=400,
            detail=f"Has alcanzado el límite de {max_emp} empresas permitidas en tu suscripción actual."
        )

    created = db.create_company_for_user(
        user_id=user["id"],
        nombre=nombre,
        rfc=rfc,
        industria=industria,
        first_branch_name=sucursal_inicial
    )
    return {
        "status": "success",
        "company": created,
        "companies": db.get_user_companies(user["id"]),
        "message": f"Empresa '{nombre}' y sucursal '{sucursal_inicial}' creadas exitosamente."
    }


@router.get("/api/companies/{empresa_id}/invite-totp")
async def api_get_company_invite_totp(
    empresa_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Obtiene el Código de Invitación de la empresa y la Clave Dinámica de 6 dígitos
    que se renueva automáticamente cada 5 minutos (300 segundos).
    Solo accesible para el creador/administrador (OWNER) de esa empresa.
    """
    info = db.get_company_invitation_totp(user["id"], empresa_id)
    if not info:
        raise HTTPException(status_code=404, detail="Empresa no encontrada o sin acceso.")
    if info.get("error") == "not_owner":
        raise HTTPException(
            status_code=403,
            detail="Solo el creador/administrador de esta empresa puede generar y ver la Clave Dinámica de invitación."
        )
    return {"status": "success", "invitation": info}


@router.post("/api/companies/join")
async def api_join_company(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """
    Permite a un usuario de RH agregarse a una empresa existente proporcionando:
    1. El Código de Invitación de la empresa (ej. EMP-QUODO-01)
    2. La Clave Dinámica vigente de 6 dígitos (que rota cada 5 minutos)
    """
    enforce_rate_limit(request, "company_join", 10, 600, extra_key=str(user["id"]))
    codigo = (payload.get("codigo_invitacion") or "").strip()
    clave = (payload.get("clave_dinamica") or "").strip()

    if not codigo or not clave:
        raise HTTPException(status_code=400, detail="Debes ingresar tanto el Código de Invitación como la Clave Dinámica de 5 minutos.")

    res = db.join_company_by_invite(user["id"], codigo, clave)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error"))

    return {
        "status": "success",
        "empresa_id": res["empresa_id"],
        "nombre": res["nombre"],
        "already_member": res.get("already_member", False),
        "companies": db.get_user_companies(user["id"]),
        "message": f"Te has vinculado exitosamente a la empresa '{res['nombre']}'."
    }


@router.delete("/api/companies/{empresa_id}/members/{member_user_id}")
async def api_remove_company_member(
    empresa_id: int,
    member_user_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """Revoca el acceso de un miembro RH de la empresa (solo creador/OWNER)."""
    res = db.remove_company_member(user["id"], empresa_id, member_user_id)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error"))
    return {
        "status": "success",
        "companies": db.get_user_companies(user["id"]),
        "message": "Acceso del miembro revocado correctamente."
    }


@router.get("/api/companies/{empresa_id}/org-chart")
async def api_get_company_org_chart(
    empresa_id: int,
    sucursal_id: Optional[int] = None,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    if not db.user_has_company_access(user["id"], empresa_id):
        raise HTTPException(status_code=403, detail="No tienes acceso a esta empresa.")
    scoped_branch = sucursal_id if (sucursal_id is not None and sucursal_id > 0) else None
    org_chart = db.get_company_org_chart(empresa_id, sucursal_id=scoped_branch)
    if not org_chart:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    return {"status": "success", "org_chart": org_chart}


@router.post("/api/branches")
async def api_create_branch(
    payload: Dict[str, Any] = Body(...),
    user: Dict[str, Any] = Depends(require_rh_active)
):
    empresa_id = int(payload.get("empresa_id") or 0)
    nombre = (payload.get("nombre") or "").strip()
    ubicacion = (payload.get("ubicacion") or "").strip()
    codigo = (payload.get("codigo") or "").strip()
    debounce = int(payload.get("debounce_seconds") or 180)
    tolerancia = int(payload.get("tolerancia_minutos") or 10)

    if not empresa_id or not nombre:
        raise HTTPException(status_code=400, detail="Empresa y nombre de la sucursal son obligatorios.")

    if not db.user_has_company_access(user["id"], empresa_id):
        raise HTTPException(status_code=403, detail="No tienes acceso a la empresa seleccionada.")

    branch = db.create_branch_for_company(
        empresa_id=empresa_id,
        nombre=nombre,
        ubicacion=ubicacion,
        codigo=codigo,
        debounce_seconds=debounce,
        tolerancia_minutos=tolerancia
    )
    return {
        "status": "success",
        "branch": branch,
        "companies": db.get_user_companies(user["id"]),
        "message": f"Sucursal '{nombre}' agregada correctamente."
    }


@router.delete("/api/branches/{branch_id}")
async def api_delete_branch(
    branch_id: int,
    user: Dict[str, Any] = Depends(require_rh_active)
):
    """Elimina de forma segura una sucursal vacía (solo OWNER y nunca la última sucursal)."""
    res = db.delete_branch_for_company(user["id"], branch_id)
    if not res.get("ok"):
        raise HTTPException(
            status_code=int(res.get("status_code") or 400),
            detail=res.get("error") or "No se pudo eliminar la sucursal."
        )
    return {
        "status": "success",
        "deleted_branch_id": res["deleted_branch_id"],
        "empresa_id": res["empresa_id"],
        "companies": db.get_user_companies(user["id"]),
        "message": f"Sucursal '{res['nombre']}' eliminada correctamente."
    }

