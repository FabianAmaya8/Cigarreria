from sqlalchemy import (
    Column,
    Integer,
    Text,
    DECIMAL,
    ForeignKey,
    UniqueConstraint,
    CheckConstraint
)
from sqlalchemy.orm import relationship

from app.database import Base


class ArqueoCaja(Base):
    """
    Detalle por caja de un cierre (una fila por caja y cierre).

    saldo_cierre = saldo contable teórico al cierre
                 = saldo_apertura + entradas - salidas.
    saldo_final  = saldo con el que continúa la caja
                 = saldo_cierre - enviado_bolsillos.
    efectivo_contado = efectivo físico contado (opcional). Es
    informativo y no se compara con el saldo contable, que incluye
    movimientos electrónicos y transferencias contables.
    """

    __tablename__ = "arqueos_caja"

    id_arqueo = Column(Integer, primary_key=True, autoincrement=True)

    id_cierre = Column(
        Integer,
        ForeignKey("cierres_dia.id_cierre"),
        nullable=False
    )

    id_caja = Column(
        Integer,
        ForeignKey("cajas.id_caja"),
        nullable=False
    )

    saldo_apertura = Column(DECIMAL(12, 2), nullable=False)
    entradas = Column(DECIMAL(12, 2), nullable=False, default=0)
    salidas = Column(DECIMAL(12, 2), nullable=False, default=0)
    saldo_cierre = Column(DECIMAL(12, 2), nullable=False)
    enviado_bolsillos = Column(DECIMAL(12, 2), nullable=False, default=0)
    saldo_final = Column(DECIMAL(12, 2), nullable=False)
    efectivo_contado = Column(DECIMAL(12, 2), nullable=True)
    observaciones = Column(Text)

    __table_args__ = (
        UniqueConstraint(
            "id_cierre",
            "id_caja",
            name="uq_arqueos_caja_cierre_caja"
        ),
        CheckConstraint(
            "entradas >= 0 AND salidas >= 0 AND enviado_bolsillos >= 0 "
            "AND (efectivo_contado IS NULL OR efectivo_contado >= 0)",
            name="chk_arqueos_caja_montos"
        ),
        CheckConstraint(
            "saldo_cierre = saldo_apertura + entradas - salidas "
            "AND saldo_final = saldo_cierre - enviado_bolsillos",
            name="chk_arqueos_caja_continuidad"
        ),
    )

    cierre = relationship("CierreDia", back_populates="arqueos")
    caja = relationship("Caja")
