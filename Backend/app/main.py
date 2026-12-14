import logging
import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from scalar_fastapi import get_scalar_api_reference

from app.core.permissions import require_auth, require_staff
from app.core.redis import redis_pos
from app.database import SessionLocal
from app.services import bolsillos_service
from app.routers import (
    almacenes,
    auth,
    bolsillos,
    cajas,
    compras,
    deudas,
    estadisticas,
    gastos,
    inventario,
    pos,
    productos,
    proveedores,
    sincronizacion,
    terceros,
    usuario_personal,
    usuarios,
    ventas,
)
from app.utils.file_storage import BASE_STORAGE_DIR

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("cigarreria")

# APP_ENV=production desactiva /docs, /redoc y /scalar.
# Se puede forzar con ENABLE_DOCS=true|false.
ENTORNO = os.getenv("APP_ENV", "development").lower()
DOCS_HABILITADAS = os.getenv(
    "ENABLE_DOCS",
    "false" if ENTORNO == "production" else "true",
).lower() in ("1", "true", "yes")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        redis_pos.ping()
        logger.info("✅ Redis conectado correctamente")

        # MySQL es la fuente de verdad: al arrancar se reconstruye la
        # caché del disponible para bolsillos.
        db = SessionLocal()
        try:
            total = bolsillos_service.reconstruir_redis(db)
            logger.info("✅ Disponible para bolsillos reconstruido desde MySQL: %s", total)
        finally:
            db.close()
    except Exception as error:
        logger.error("❎ Error conectando a Redis o reconstruyendo el disponible: %s", error)
    yield


app = FastAPI(
    title="Cigarreria API",
    version="1.0.0",
    docs_url="/docs" if DOCS_HABILITADAS else None,
    redoc_url="/redoc" if DOCS_HABILITADAS else None,
    openapi_url="/openapi.json" if DOCS_HABILITADAS else None,
    lifespan=lifespan,
)

app.mount(
    "/uploads",
    StaticFiles(directory=BASE_STORAGE_DIR),
    name="uploads",
)

# CORS abierto a cualquier origen. Es seguro aquí porque la autenticación
# va en la cabecera Authorization (Bearer), NO en cookies, por eso
# allow_credentials debe ser False. La protección real son el token y los
# roles de cada endpoint.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Error-Code", "Retry-After"],
    max_age=600,
)

# Permisos por router (REGLAS.md §4). Los roles se leen de la base.
#   - auth: público (registro de clientes y login).
#   - staff (administrador y vendedor): operación del negocio.
#   - auth: deudas (el cliente consulta las propias) y productos
#     (lectura para cualquier usuario autenticado; la escritura exige
#     staff en cada endpoint).
#   - usuarios, perfil, terceros y cajas validan permisos en cada endpoint
#     (algunas acciones son solo del administrador).
SOLO_STAFF = [Depends(require_staff)]
AUTENTICADO = [Depends(require_auth)]

app.include_router(almacenes.router, dependencies=SOLO_STAFF)
app.include_router(auth.router, tags=["Autenticacion"])
app.include_router(bolsillos.router, dependencies=SOLO_STAFF)
app.include_router(cajas.router, dependencies=SOLO_STAFF)
app.include_router(compras.router, dependencies=SOLO_STAFF)
app.include_router(deudas.router, dependencies=AUTENTICADO)
app.include_router(estadisticas.router, dependencies=SOLO_STAFF)
app.include_router(gastos.router, dependencies=SOLO_STAFF)
app.include_router(inventario.router, dependencies=SOLO_STAFF)
app.include_router(pos.router, dependencies=SOLO_STAFF)
app.include_router(productos.router, dependencies=AUTENTICADO)
app.include_router(proveedores.router, dependencies=SOLO_STAFF)
# Sincronización: cualquier usuario autenticado; cada uno recibe solo los
# dominios que su rol puede consultar (PLAN_OFFLINE.md, fase A1).
app.include_router(sincronizacion.router)
app.include_router(terceros.router, dependencies=SOLO_STAFF)
app.include_router(usuario_personal.router)
app.include_router(usuarios.router)
app.include_router(ventas.router, dependencies=SOLO_STAFF)

if DOCS_HABILITADAS:
    def documentacion_scalar(request: Request):
        # Tailscale publica la API en https://<equipo>/api y quita ese prefijo
        # antes de llegar aquí (en :8443 la publica sin prefijo). Con rutas
        # absolutas, la especificación y las peticiones de prueba irían al
        # frontend. La especificación se pide con URL relativa (se resuelve
        # junto a la página) y el servidor de pruebas se elige según por dónde
        # llegó la página; el otro queda disponible en el selector de Scalar.
        por_proxy = request.headers.get("x-forwarded-host", "")
        directo = {"url": "/", "description": "Directo (puerto 8000 o :8443)"}
        con_prefijo = {"url": "/api", "description": "Por Tailscale (prefijo /api)"}
        servidores = [con_prefijo, directo] if por_proxy and ":" not in por_proxy else [directo, con_prefijo]
        return get_scalar_api_reference(openapi_url="openapi.json", servers=servidores)

    # Ruta simple (no de la API), como /docs: no aparece en la especificación.
    app.add_route("/scalar", documentacion_scalar, include_in_schema=False)
