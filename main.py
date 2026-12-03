"""
ACCESS — Plataforma Cloud SaaS de Control de Asistencia Biométrica y Pre-Nómina
Punto de entrada principal de la aplicación FastAPI.
Los endpoints están organizados por dominio dentro del paquete `routers/`.
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import uvicorn

import config
import core.database as db
from routers.common import ASSETS_DIR
from routers import (
    admin_saas,
    auth,
    companies,
    dashboard,
    devices,
    employees,
    pages,
    schedules_areas,
    settings_reports,
    webhooks,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Modo One-Way Push (Reloj ➔ Servidor): El servidor NO realiza conexiones salientes hacia el reloj.
    db.init_db()
    yield


app = FastAPI(
    title="ACCESS Cloud — Control de Asistencia y Pre-Nómina Multi-Tenant",
    description="Plataforma SaaS de Gestión Remota de Relojes Hikvision (One-Way Push)",
    version="3.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
)


@app.middleware("http")
async def no_cache_Dynamic(request: Request, call_next):
    path = request.url.path
    response = await call_next(request)
    if path.startswith("/iclock"):
        response.headers["Cache-Control"] = "no-cache"
        return response
    if path.startswith("/assets/js/") or path in ["/dashboard", "/login", "/"]:
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate, max-age=0"
    return response


if ASSETS_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")

# Registro de routers por dominio
app.include_router(pages.router)
app.include_router(auth.router)
app.include_router(admin_saas.router)
app.include_router(companies.router)
app.include_router(webhooks.router)
app.include_router(dashboard.router)
app.include_router(devices.router)
app.include_router(employees.router)
app.include_router(schedules_areas.router)
app.include_router(settings_reports.router)


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=config.PORT)
