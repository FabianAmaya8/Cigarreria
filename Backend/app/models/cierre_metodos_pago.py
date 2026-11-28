from sqlalchemy import (
    Column,
    Integer,
    DECIMAL,
    ForeignKey,
    UniqueConstraint,
    CheckConstraint
)
from sqlalchemy.orm import relationship

from app.database import Base


class CierreMetodoPago(Base):
    """
    Composición por método de pago del periodo de un cierre
    (ventas y abonos). total = total_recibido - total_vueltas.
    Es informativa: no se asigna a ninguna caja.
    """

    __tablename__ = "cierre_metodos_pago"

    id_detalle = Column(Integer, primary_key=True, autoincrement=True)

    id_cierre = Column(
        Integer,
        ForeignKey("cierres_dia.id_cierre"),
        nullable=False
    )

    id_metodo_pago = Column(
        Integer,
        ForeignKey("metodos_pago.id_metodo"),
        nullable=False
    )

    total_recibido = Column(DECIMAL(12, 2), nullable=False, default=0)
    total_vueltas = Column(DECIMAL(12, 2), nullable=False, default=0)
    total = Column(DECIMAL(12, 2), nullable=False)

    __table_args__ = (
        UniqueConstraint(
            "id_cierre",
            "id_metodo_pago",
            name="uq_cierre_metodos_pago"
        ),
        CheckConstraint(
            "total = total_recibido - total_vueltas",
            name="chk_cierre_metodos_pago_total"
        ),
    )

    cierre = relationship("CierreDia", back_populates="metodos_pago")
    metodo_pago = relationship("MetodoPago")
