from sqlalchemy import (
    Column,
    Integer,
    String,
    DECIMAL,
    ForeignKey,
    TIMESTAMP,
    Text,
    Enum,
    CheckConstraint
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base
import enum


class EstadoDeuda(str, enum.Enum):
    pendiente = "pendiente"
    pagada = "pagada"
    parcial = "parcial"


class Deuda(Base):
    """
    Deuda de un cliente.

    total = total original (productos + adicionales + recargas + chance);
    nunca se modifica. saldo = valor pendiente; lo reducen los abonos.
    id_usuario = cliente deudor; id_usuario_registro = usuario del
    sistema que la registró.
    """

    __tablename__ = "deudas"

    id_deuda = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    id_usuario = Column(
        Integer,
        ForeignKey("usuarios.id_usuario")
    )

    id_usuario_registro = Column(
        Integer,
        ForeignKey("usuarios.id_usuario"),
        nullable=True
    )

    fecha = Column(
        TIMESTAMP,
        server_default=func.now()
    )

    total = Column(
        DECIMAL(12, 2),
        nullable=False
    )

    saldo = Column(
        DECIMAL(12, 2),
        nullable=False
    )

    estado = Column(
        Enum(EstadoDeuda),
        default=EstadoDeuda.pendiente,
        nullable=False
    )

    observaciones = Column(Text)

    clave_operacion = Column(
        String(100),
        unique=True,
        nullable=True
    )

    __table_args__ = (
        CheckConstraint("total > 0", name="chk_deudas_total"),
        CheckConstraint(
            "saldo >= 0 AND saldo <= total",
            name="chk_deudas_saldo_rango"
        ),
        CheckConstraint(
            "(estado = 'pendiente' AND saldo = total) "
            "OR (estado = 'parcial' AND saldo > 0 AND saldo < total) "
            "OR (estado = 'pagada' AND saldo = 0)",
            name="chk_deudas_estado_saldo"
        ),
    )

    usuario = relationship(
        "Usuario",
        back_populates="deudas",
        foreign_keys=[id_usuario]
    )

    usuario_registro = relationship(
        "Usuario",
        foreign_keys=[id_usuario_registro]
    )

    detalles = relationship(
        "DetalleDeuda",
        back_populates="deuda",
        cascade="all, delete-orphan"
    )

    abonos = relationship(
        "PagoVenta",
        back_populates="deuda"
    )

    conceptos = relationship(
        "ConceptoCobro",
        back_populates="deuda"
    )
