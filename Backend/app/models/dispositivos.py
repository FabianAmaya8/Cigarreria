from sqlalchemy import (
    Column,
    Integer,
    String,
    CHAR,
    Enum,
    TIMESTAMP,
    ForeignKey,
)
from sqlalchemy.sql import func

from app.database import Base


class Dispositivo(Base):
    """
    Instalación de la app (o navegador) que usa el sistema (PLAN_OFFLINE.md, sección 2.5).

    - identificador: UUID que genera la propia instalación y conserva mientras no se
      desinstale. Lo envía el cliente en la cabecera X-Id-Dispositivo: es un dato
      informativo y de trazabilidad, NUNCA se usa para autorizar.
    - Se registra o actualiza al iniciar sesión y al aplicar una operación hecha sin
      conexión; no en cada petición.
    - No guarda tokens de notificaciones push: esos irán en una tabla aparte.
    """
    __tablename__ = "dispositivos"

    id_dispositivo = Column(Integer, primary_key=True, autoincrement=True)

    identificador = Column(CHAR(36), nullable=False, unique=True)

    plataforma = Column(
        Enum("windows", "linux", "android", "web", "otra", name="plataforma_dispositivo"),
        nullable=False,
    )

    # Última versión de la app vista en ese dispositivo.
    version_app = Column(String(20), nullable=True)

    # Último usuario que inició sesión en él (no sustituye a una futura tabla de sesiones).
    id_usuario_ultimo = Column(Integer, ForeignKey("usuarios.id_usuario"), nullable=True)

    # Fechas en UTC.
    fecha_registro = Column(TIMESTAMP, nullable=False, server_default=func.now())
    ultima_actividad = Column(TIMESTAMP, nullable=False, server_default=func.now())
