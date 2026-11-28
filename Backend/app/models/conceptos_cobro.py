from sqlalchemy import (
    Column,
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


class ConceptoCobro(Base):
    """
    Recarga, chance o adicional incluido en una venta o deuda
    (exactamente una de las dos). No son productos y no generan
    movimientos de inventario.

    id_caja = caja a la que pertenece el concepto:
    recarga -> Recargas, chance -> Chance, adicional -> Principal.
    También es la base de lo "generado" para cada tercero.
    """

    __tablename__ = "conceptos_cobro"

    id_concepto = Column(Integer, primary_key=True, autoincrement=True)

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

    tipo = Column(
        Enum("recarga", "chance", "adicional", name="tipo_concepto_cobro"),
        nullable=False
    )

    id_caja = Column(
        Integer,
        ForeignKey("cajas.id_caja"),
        nullable=False
    )

    descripcion = Column(String(255), nullable=True)

    valor = Column(DECIMAL(12, 2), nullable=False)

    fecha = Column(
        TIMESTAMP,
        nullable=False,
        server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint("valor > 0", name="chk_conceptos_cobro_valor"),
        CheckConstraint(
            "(id_venta IS NULL) <> (id_deuda IS NULL)",
            name="chk_conceptos_cobro_origen"
        ),
    )

    venta = relationship("Venta", back_populates="conceptos")
    deuda = relationship("Deuda", back_populates="conceptos")
    caja = relationship("Caja")
