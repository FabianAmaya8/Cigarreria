"""
Identificación de dispositivos (PLAN_OFFLINE.md, sección 2.5).

Cada instalación de la app (y cada navegador) genera un identificador propio (UUID)
y lo envía en todas las peticiones:

    X-Id-Dispositivo  UUID de la instalación
    X-Plataforma      windows | linux | android | web
    X-Version-App     versión de la app (p. ej. 26.12.100)

Es un dato informativo y de trazabilidad: NUNCA se usa para autorizar (el cliente
puede enviar cualquier valor). Una cabecera ausente o inválida no rompe nada: la
operación sigue sin dispositivo (NULL).

El dispositivo se registra o actualiza al iniciar sesión y al aplicar una operación
hecha sin conexión; no en cada petición, para no escribir constantemente en la base.
"""
import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.tiempo import ahora_utc
from app.models.dispositivos import Dispositivo

logger = logging.getLogger("cigarreria.dispositivos")

CABECERA_ID = "X-Id-Dispositivo"
CABECERA_PLATAFORMA = "X-Plataforma"
CABECERA_VERSION = "X-Version-App"

PLATAFORMAS = ("windows", "linux", "android", "web", "otra")
LARGO_MAXIMO_VERSION = 20

# Margen para diferencias de reloj entre el dispositivo y el servidor.
MARGEN_FECHA_FUTURA = timedelta(minutes=5)


@dataclass(frozen=True)
class DatosDispositivo:
    identificador: str
    plataforma: str
    version_app: Optional[str]


def leer_cabeceras(request: Optional[Request]) -> Optional[DatosDispositivo]:
    """
    Lee y valida las cabeceras del dispositivo. Devuelve None si no hay un
    identificador válido (UUID). Una plataforma desconocida se guarda como 'otra'.
    """
    if request is None:
        return None
    texto = (request.headers.get(CABECERA_ID) or "").strip()
    if not texto:
        return None
    try:
        identificador = str(uuid.UUID(texto))
    except ValueError:
        return None

    plataforma = (request.headers.get(CABECERA_PLATAFORMA) or "").strip().lower()
    if plataforma not in PLATAFORMAS:
        plataforma = "otra"

    version = (request.headers.get(CABECERA_VERSION) or "").strip()[:LARGO_MAXIMO_VERSION] or None
    return DatosDispositivo(identificador, plataforma, version)


def registrar_dispositivo(
    db: Session,
    datos: Optional[DatosDispositivo],
    id_usuario: Optional[int] = None,
) -> Optional[Dispositivo]:
    """
    Crea o actualiza el dispositivo (por identificador) SIN confirmar: forma parte de
    la transacción de quien llama. Devuelve None si no hay datos válidos.

    Si dos peticiones registran el mismo identificador a la vez, la segunda choca con
    el índice único; se resuelve con un SAVEPOINT y se usa el que ya existe.
    """
    if datos is None:
        return None

    ahora = ahora_utc()
    dispositivo = (
        db.query(Dispositivo)
        .filter(Dispositivo.identificador == datos.identificador)
        .first()
    )
    if dispositivo is None:
        try:
            with db.begin_nested():
                dispositivo = Dispositivo(
                    identificador=datos.identificador,
                    plataforma=datos.plataforma,
                    version_app=datos.version_app,
                    id_usuario_ultimo=id_usuario,
                    fecha_registro=ahora,
                    ultima_actividad=ahora,
                )
                db.add(dispositivo)
                db.flush()
            return dispositivo
        except IntegrityError:
            dispositivo = (
                db.query(Dispositivo)
                .filter(Dispositivo.identificador == datos.identificador)
                .first()
            )
            if dispositivo is None:
                return None

    dispositivo.plataforma = datos.plataforma
    if datos.version_app:
        dispositivo.version_app = datos.version_app
    if id_usuario is not None:
        dispositivo.id_usuario_ultimo = id_usuario
    dispositivo.ultima_actividad = ahora
    db.flush()
    return dispositivo


def buscar_dispositivo(db: Session, datos: Optional[DatosDispositivo]) -> Optional[Dispositivo]:
    """Dispositivo ya registrado con ese identificador (sin crearlo ni modificarlo)."""
    if datos is None:
        return None
    return (
        db.query(Dispositivo)
        .filter(Dispositivo.identificador == datos.identificador)
        .first()
    )


def fecha_dispositivo_utc(fecha: Optional[datetime]) -> Optional[datetime]:
    """
    Convierte la fecha informativa del dispositivo a UTC sin zona (como se guarda en
    MySQL). Sin zona se interpreta como UTC. Rechaza fechas futuras (más allá de un
    margen de unos minutos por diferencias de reloj).
    """
    if fecha is None:
        return None
    if fecha.tzinfo is not None:
        fecha = fecha.astimezone(timezone.utc).replace(tzinfo=None)
    if fecha > ahora_utc() + MARGEN_FECHA_FUTURA:
        raise HTTPException(
            status_code=400,
            detail="La fecha de registro del dispositivo no puede estar en el futuro. Revisa la hora del dispositivo.",
        )
    return fecha
