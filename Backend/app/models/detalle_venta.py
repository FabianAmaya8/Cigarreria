
from sqlalchemy import (
    Column,
    Integer,
    BigInteger,
    DECIMAL,
    ForeignKey,
    ForeignKeyConstraint,
    Computed,
    Index
)
from sqlalchemy.orm import relationship

from app.database import Base


class DetalleVenta(Base):
    __tablename__ = "detalle_venta"

    id_detalle_venta = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    id_venta = Column(
        Integer,
        ForeignKey(
            "ventas.id_venta",
            ondelete="CASCADE"
        )
    )

    id_producto = Column(
        Integer,
        ForeignKey("productos.id_producto")
    )

    id_presentacion = Column(
        Integer,
        nullable=False
    )

    factor_conversion = Column(
        Integer,
        nullable=False,
        default=1
    )

    cantidad = Column(
        Integer,
        nullable=False
    )

    precio_unitario = Column(
        DECIMAL(12, 2),
        nullable=False
    )

    subtotal = Column(
        DECIMAL(12, 2),
        Computed(
            "cantidad * precio_unitario",
            persisted=True
        )
    )

    cantidad_base = Column(
        BigInteger,
        Computed(
            "cantidad * factor_conversion",
            persisted=True
        )
    )

    __table_args__ = (
        Index(
            "idx_detalle_venta_presentacion",
            "id_presentacion",
            "id_producto"
        ),
        ForeignKeyConstraint(
            ["id_presentacion", "id_producto"],
            [
                "presentaciones_producto.id_presentacion",
                "presentaciones_producto.id_producto"
            ],
            name="fk_detalle_venta_presentacion"
        ),
    )

    venta = relationship(
        "Venta",
        back_populates="detalles"
    )

    producto = relationship(
        "Producto",
        foreign_keys=[id_producto],
        overlaps="detalles_venta"
    )

    presentacion = relationship(
        "PresentacionProducto",
        back_populates="detalles_venta",
        foreign_keys=[id_presentacion, id_producto],
        overlaps="producto"
    )
