from sqlalchemy import (
    Column,
    BigInteger,
    Integer,
    String,
    DECIMAL,
    Enum,
    TIMESTAMP,
    ForeignKey,
    CheckConstraint
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class Gasto(Base):
    """
    Gasto pagado con dinero de la caja Principal (almuerzo, empanadas...).

    - id_movimiento: salida de Principal en libro_mayor (tipo 'gasto').
    - id_metodo: método con que se pagó. Si es de efectivo, el gasto
      también resta del efectivo estimado del turno (REGLAS §8.9).
    - Anulación: solo administrador. Registra el movimiento inverso
      (id_movimiento_reversion); el gasto se conserva como 'anulado'.
    """

    __tablename__ = "gastos"

    id_gasto = Column(Integer, primary_key=True, autoincrement=True)

    fecha = Column(TIMESTAMP, server_default=func.now())

    descripcion = Column(String(255), nullable=False)

    monto = Column(DECIMAL(12, 2), nullable=False)

    id_metodo = Column(
        Integer,
        ForeignKey("metodos_pago.id_metodo"),
        nullable=False
    )

    id_usuario = Column(
        Integer,
        ForeignKey("usuarios.id_usuario"),
        nullable=False
    )

    id_movimiento = Column(
        BigInteger,
        ForeignKey("libro_mayor.id_movimiento"),
        unique=True,
        nullable=False
    )

    estado = Column(
        Enum("activo", "anulado", name="estado_gasto"),
        nullable=False,
        default="activo"
    )

    fecha_anulacion = Column(TIMESTAMP, nullable=True)

    id_usuario_anulacion = Column(
        Integer,
        ForeignKey("usuarios.id_usuario"),
        nullable=True
    )

    motivo_anulacion = Column(String(255), nullable=True)

    id_movimiento_reversion = Column(
        BigInteger,
        ForeignKey("libro_mayor.id_movimiento"),
        unique=True,
        nullable=True
    )

    # Evita registrar dos veces el mismo gasto por reintentos.
    clave_operacion = Column(String(100), unique=True, nullable=True)

    __table_args__ = (
        CheckConstraint("monto > 0", name="chk_gastos_monto"),
    )

    metodo = relationship("MetodoPago")
    usuario = relationship("Usuario", foreign_keys=[id_usuario])
    usuario_anulacion = relationship("Usuario", foreign_keys=[id_usuario_anulacion])
