
from sqlalchemy import (
    Column,
    Integer,
    BigInteger,
    DECIMAL,
    ForeignKey,
    ForeignKeyConstraint,
    Enum,
    Computed,
    Index
)
from sqlalchemy.orm import relationship

from app.database import Base


class DetalleCompra(Base):
    __tablename__ = "detalle_compra"

    id_detalle_compra = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    id_compra = Column(
        Integer,
        ForeignKey(
            "compras.id_compra",
            ondelete="CASCADE"
        ),
        nullable=False
    )

    id_producto = Column(
        Integer,
        ForeignKey("productos.id_producto"),
        nullable=False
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

    cantidad_solicitada = Column(
        Integer,
        nullable=False
    )

    cantidad_recibida = Column(
        Integer,
        nullable=False,
        default=0
    )

    precio_pedido = Column(
        DECIMAL(12, 2),
        nullable=False
    )

    precio_recibido = Column(
        DECIMAL(12, 2),
        nullable=True
    )

    estado = Column(
        Enum(
            "pendiente",
            "parcial",
            "completo",
            "no_recibido",
            name="estado_detalle_compra"
        ),
        nullable=False,
        default="pendiente"
    )

    subtotal_pedido = Column(
        DECIMAL(12, 2),
        Computed(
            "cantidad_solicitada * precio_pedido",
            persisted=True
        )
    )

    subtotal_recibido = Column(
        DECIMAL(12, 2),
        Computed(
            """
            cantidad_recibida *
            COALESCE(precio_recibido, precio_pedido)
            """,
            persisted=True
        )
    )

    cantidad_base_solicitada = Column(
        BigInteger,
        Computed(
            "cantidad_solicitada * factor_conversion",
            persisted=True
        )
    )

    cantidad_base_recibida = Column(
        BigInteger,
        Computed(
            "cantidad_recibida * factor_conversion",
            persisted=True
        )
    )

    __table_args__ = (
        Index(
            "idx_detalle_compra_presentacion",
            "id_presentacion",
            "id_producto"
        ),
        ForeignKeyConstraint(
            ["id_presentacion", "id_producto"],
            [
                "presentaciones_producto.id_presentacion",
                "presentaciones_producto.id_producto"
            ],
            name="fk_detalle_compra_presentacion"
        ),
    )

    compra = relationship(
        "Compra",
        back_populates="detalles"
    )

    producto = relationship(
        "Producto",
        back_populates="detalles_compra",
        foreign_keys=[id_producto],
        overlaps="detalles_compra"
    )

    presentacion = relationship(
        "PresentacionProducto",
        back_populates="detalles_compra",
        foreign_keys=[id_presentacion, id_producto],
        overlaps="detalles_compra,producto"
    )

    movimientos_inventario = relationship(
        "MovimientoInventario",
        back_populates="detalle_compra"
    )

    devoluciones = relationship(
        "DetalleDevolucionCompra",
        back_populates="detalle_compra"
    )
