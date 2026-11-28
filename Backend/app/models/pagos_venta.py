from sqlalchemy import (
    Column,
    Integer,
    DECIMAL,
    Enum,
    Text,
    TIMESTAMP,
    ForeignKey,
    CheckConstraint
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class PagoVenta(Base):
    """
    Registro informativo por método de pago de una venta o de un abono
    a deuda (exactamente uno de los dos).

    tipo = 'pago':   dinero recibido por ese método. Si las vueltas se
                     entregaron por el mismo método, se guarda el neto.
    tipo = 'vuelto': vueltas en efectivo entregadas cuando el pago se
                     recibió por un método diferente.

    No determina la caja de destino; los saldos se registran en
    libro_mayor según el concepto.
    """

    __tablename__ = "pagos_venta"

    id_pago = Column(Integer, primary_key=True, autoincrement=True)

    id_venta = Column(
        Integer,
        ForeignKey("ventas.id_venta"),
        nullable=True
    )

    id_deuda = Column(
        Integer,
        ForeignKey("deudas.id_deuda"),
        nullable=True
    )

    id_metodo = Column(
        Integer,
        ForeignKey("metodos_pago.id_metodo"),
        nullable=False
    )

    tipo = Column(
        Enum("pago", "vuelto", name="tipo_pago_venta"),
        nullable=False,
        default="pago"
    )

    monto = Column(DECIMAL(12, 2), nullable=False)

    id_usuario = Column(
        Integer,
        ForeignKey("usuarios.id_usuario"),
        nullable=False
    )

    fecha = Column(
        TIMESTAMP,
        nullable=False,
        server_default=func.now()
    )

    observaciones = Column(Text)

    __table_args__ = (
        CheckConstraint("monto > 0", name="chk_pagos_venta_monto"),
        CheckConstraint(
            "(id_venta IS NULL) <> (id_deuda IS NULL)",
            name="chk_pagos_venta_origen"
        ),
    )

    venta = relationship("Venta", back_populates="pagos")
    deuda = relationship("Deuda", back_populates="abonos")
    metodo = relationship("MetodoPago")
    usuario = relationship("Usuario")
