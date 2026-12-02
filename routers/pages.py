"""Rutas HTML y estáticos raíz (/, /login, /dashboard, /favicon.ico)."""

from fastapi import APIRouter, Request, Response
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse

import core.database as db
from routers.common import ASSETS_DIR, TEMPLATES_DIR

router = APIRouter(tags=["Pages"])

@router.get("/favicon.ico", include_in_schema=False)
async def favicon_ico():
    fav_path = ASSETS_DIR / "access_dark.ico"
    if fav_path.exists():
        return FileResponse(fav_path, media_type="image/x-icon")
    return Response(status_code=404)


@router.get("/", response_class=RedirectResponse)
async def root_redirect():
    return RedirectResponse(url="/login")


@router.get("/login", response_class=HTMLResponse)
async def login_page(request: Request):
    token = request.cookies.get("access_session")
    if token and db.get_user_from_session(token):
        return RedirectResponse(url="/dashboard", status_code=302)
    login_file = TEMPLATES_DIR / "login.html"
    return HTMLResponse(content=login_file.read_text(encoding="utf-8"))


@router.get("/dashboard", response_class=HTMLResponse)
async def dashboard_page(request: Request):
    token = request.cookies.get("access_session")
    user = db.get_user_from_session(token) if token else None
    if not user:
        return RedirectResponse(url="/login", status_code=302)
    dash_file = TEMPLATES_DIR / "dashboard.html"
    return HTMLResponse(content=dash_file.read_text(encoding="utf-8"))

