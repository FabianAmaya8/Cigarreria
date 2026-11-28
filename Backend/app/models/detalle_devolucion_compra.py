
from sqlalchemy import (
    Column,
    Integer,
    BigInteger,
    String,
    ForeignKey,
    ForeignKeyConstraint,
    Computed,
    Index
)
from sqlalchemy.orm import relationship

from app.database import Base


class DetalleDevolucionCompra(Base):
    __tablename__ = "detalle_devolucion_compra"

    id_detalle_devolucion = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    id_devolucion = Column(
        Integer,
        ForeignKey(
            "devoluciones_compra.id_devolucion",
            ondelete="CASCADE"
        ),
        nullable=False
    )

    id_detalle_compra = Column(
        Integer,
        ForeignKey("detalle_compra.id_detalle_compra"),
        nullable=False
    )

    id_producto = Column(
        Integer,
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

    cantidad = Column(
        Integer,
        nullable=False
    )

    cantidad_base = Column(
        BigInteger,
        Computed(
            "cantidad * factor_conversion",
            persisted=True
        )
    )

    motivo = Column(
        String(255)
    )

    __table_args__ = (
        Index(
            "idx_devolucion_presentacion",
            "id_presentacion",
            "id_producto"
        ),
        ForeignKeyConstraint(
            ["id_presentacion", "id_producto"],
            [
                "presentaciones_producto.id_presentacion",
                "presentaciones_producto.id_producto"
            ],
            name="fk_devolucion_presentacion"
        ),
    )

    devolucion = relationship(
        "DevolucionCompra",
        back_populates="detalles"
    )

    detalle_compra = relationship(
        "DetalleCompra",
        back_populates="devoluciones"
    )

    presentacion = relationship(
        "PresentacionProducto",
        back_populates="detalles_devolucion",
        foreign_keys=[id_presentacion, id_producto]
    )
