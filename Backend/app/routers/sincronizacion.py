"""
Sincronización entre dispositivos (PLAN_OFFLINE.md, fase A1).

    GET /api/sincronizacion/versiones  → época y versión de cada dominio, para
                                         ponerse al día tras una desconexión.
    GET /api/sincronizacion/eventos    → Server-Sent Events con los cambios.

Los avisos no contienen datos: solo dominios y versiones. Cada usuario recibe
únicamente los dominios que su rol puede consultar (core/sincronizacion.py).

Formato del flujo (text/event-stream):
    retry: 3000
    event: estado    data: {"epoca": "...", "versiones": {...}}   (al conectar)
    event: cambios   data: {"epoca": "...", "versiones": {...}}   (cada cambio)
    : ping                                                      (cada 20 s)
El servidor cierra el flujo a los 30 minutos; el cliente reconecta y así se
vuelve a validar el token y el estado del usuario.
"""
import asyncio
import json
import logging
import time

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core import sincronizacion
from app.core.redis import crear_redis_async
from app.core.security import get_current_user
from app.database import get_db
from app.models.usuarios import Usuario
from app.schemas.sincronizacion import EstadoSincronizacionResponse

logger = logging.getLogger("cigarreria.sincronizacion")

router = APIRouter(prefix="/api/sincronizacion", tags=["Sincronización"])

# Variables de módulo para que las pruebas puedan acortarlas.
INTERVALO_PING_S = 20
DURACION_MAXIMA_S = 30 * 60
ESPERA_MENSAJE_S = 1.0
REINTENTO_MS = 3000

_NO_DISPONIBLE = "La sincronización no está disponible en este momento"


def _evento(nombre: str, datos: dict) -> str:
    return f"event: {nombre}\ndata: {json.dumps(datos, ensure_ascii=False)}\n\n"


@router.get("/versiones", response_model=EstadoSincronizacionResponse)
def obtener_versiones(user: Usuario = Depends(get_current_user)):
    try:
        return sincronizacion.obtener_estado(sincronizacion.dominios_visibles(user.rol))
    except Exception as error:  # noqa: BLE001
        logger.warning("No se pudieron leer las versiones: %s", error)
        raise HTTPException(status_code=503, detail=_NO_DISPONIBLE)


async def _flujo(cliente, pubsub, permitidos):
    try:
        estado = await run_in_threadpool(sincronizacion.obtener_estado, permitidos)
        yield f"retry: {REINTENTO_MS}\n" + _evento("estado", estado)

        inicio = ultimo_envio = time.monotonic()
        while time.monotonic() - inicio < DURACION_MAXIMA_S:
            mensaje = await pubsub.get_message(
                ignore_subscribe_messages=True, timeout=ESPERA_MENSAJE_S
            )
            if mensaje and mensaje.get("type") == "message":
                try:
                    cambio = sincronizacion.filtrar_cambio(json.loads(mensaje["data"]), permitidos)
                except (TypeError, ValueError):
                    continue
                if cambio["versiones"]:
                    yield _evento("cambios", cambio)
                    ultimo_envio = time.monotonic()
            elif mensaje is None:
                # get_message puede volver antes del tiempo de espera.
                await asyncio.sleep(0)
            if time.monotonic() - ultimo_envio >= INTERVALO_PING_S:
                yield ": ping\n\n"
                ultimo_envio = time.monotonic()
    except asyncio.CancelledError:
        # El cliente se desconectó.
        raise
    except Exception as error:  # noqa: BLE001 — el cliente reconectará
        logger.warning("Flujo de sincronización interrumpido: %s", error)
    finally:
        try:
            await pubsub.unsubscribe()
            await pubsub.close()
            await cliente.close()
        except Exception:  # noqa: BLE001
            pass


@router.get("/eventos")
async def eventos(
    user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Se lee el rol y se libera la conexión de MySQL antes de abrir un flujo
    # que dura hasta 30 minutos (no debe ocupar una conexión del pool).
    permitidos = sincronizacion.dominios_visibles(user.rol)
    await run_in_threadpool(db.rollback)

    cliente = crear_redis_async()
    pubsub = cliente.pubsub()
    try:
        # Suscribirse antes de leer el estado: no se pierde ningún cambio entre ambos.
        await pubsub.subscribe(sincronizacion.CANAL)
    except Exception as error:  # noqa: BLE001
        logger.warning("No se pudo abrir el canal de sincronización: %s", error)
        try:
            await cliente.close()
        except Exception:  # noqa: BLE001
            pass
        raise HTTPException(status_code=503, detail=_NO_DISPONIBLE)

    return StreamingResponse(
        _flujo(cliente, pubsub, permitidos),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
