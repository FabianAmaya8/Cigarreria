
from sqlalchemy import (
    Column,
    Integer,
    String,
    DECIMAL,
    Boolean,
    ForeignKey,
    ForeignKeyConstraint,
    Computed,
    UniqueConstraint,
    CheckConstraint
)
from sqlalchemy.orm import relationship

from app.database import Base


class PresentacionProducto(Base):
    __tablename__ = "presentaciones_producto"

    id_presentacion = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    id_producto = Column(
        Integer,
        ForeignKey("productos.id_producto"),
        nullable=False
    )

    nombre = Column(
        String(100),
        nullable=False
    )

    cantidad_base = Column(
        Integer,
        nullable=False
    )

    precio_venta = Column(
        DECIMAL(12, 2),
        nullable=False,
        default=0
    )

    codigo_barras = Column(
        String(50),
        unique=True,
        nullable=True
    )

    imagen = Column(
        String(255),
        nullable=True
    )

    es_unidad_base = Column(
        Boolean,
        nullable=False,
        default=False
    )

    permite_compra = Column(
        Boolean,
        nullable=False,
        default=True
    )

    permite_venta = Column(
        Boolean,
        nullable=False,
        default=True
    )

    # Presentación inferior (mismo producto) en la que se convierte al
    # abrirse o descomponerse.
    id_presentacion_destino = Column(
        Integer,
        nullable=True
    )

    apertura_automatica = Column(
        Boolean,
        nullable=False,
        default=False
    )

    descomponer_al_recibir = Column(
        Boolean,
        nullable=False,
        default=False
    )

    permite_armar_con_sueltas = Column(
        Boolean,
        nullable=False,
        default=False
    )

    activo = Column(
        Boolean,
        nullable=False,
        default=True
    )

    id_producto_base = Column(
        Integer,
        Computed(
            """
            CASE
                WHEN es_unidad_base = TRUE THEN id_producto
                ELSE NULL
            END
            """,
            persisted=True
        )
    )

    __table_args__ = (
        UniqueConstraint(
            "id_producto",
            "nombre",
            name="uq_presentacion_producto_nombre"
        ),
        UniqueConstraint(
            "id_producto_base",
            name="uq_presentacion_base_producto"
        ),
        UniqueConstraint(
            "id_presentacion",
            "id_producto",
            name="uq_presentacion_id_producto"
        ),
        UniqueConstraint(
            "codigo_barras",
            name="uq_presentacion_codigo_barras"
        ),
        CheckConstraint(
            "cantidad_base > 0",
            name="chk_presentacion_cantidad_base"
        ),
        CheckConstraint(
            "es_unidad_base = FALSE OR id_presentacion_destino IS NULL",
            name="chk_presentacion_base_sin_destino"
        ),
        CheckConstraint(
            "apertura_automatica = FALSE OR id_presentacion_destino IS NOT NULL",
            name="chk_presentacion_apertura_requiere_destino"
        ),
        CheckConstraint(
            "descomponer_al_recibir = FALSE OR id_presentacion_destino IS NOT NULL",
            name="chk_presentacion_descomponer_requiere_destino"
        ),
        # El destino debe pertenecer al mismo producto.
        ForeignKeyConstraint(
            ["id_presentacion_destino", "id_producto"],
            [
                "presentaciones_producto.id_presentacion",
                "presentaciones_producto.id_producto"
            ],
            name="fk_presentacion_destino"
        ),
    )

    producto = relationship(
        "Producto",
        back_populates="presentaciones"
    )

    detalles_compra = relationship(
        "DetalleCompra",
        back_populates="presentacion",
        foreign_keys="[DetalleCompra.id_presentacion, DetalleCompra.id_producto]",
        overlaps="detalles_compra"
    )

    detalles_venta = relationship(
        "DetalleVenta",
        back_populates="presentacion",
        foreign_keys="[DetalleVenta.id_presentacion, DetalleVenta.id_producto]"
    )

    detalles_deuda = relationship(
        "DetalleDeuda",
        back_populates="presentacion",
        foreign_keys="[DetalleDeuda.id_presentacion, DetalleDeuda.id_producto]"
    )

    detalles_devolucion = relationship(
        "DetalleDevolucionCompra",
        back_populates="presentacion",
        foreign_keys="[DetalleDevolucionCompra.id_presentacion, DetalleDevolucionCompra.id_producto]"
    )

    movimientos_inventario = relationship(
        "MovimientoInventario",
        back_populates="presentacion",
        foreign_keys="MovimientoInventario.id_presentacion"
    )

    def __repr__(self):
        return (
            f"<PresentacionProducto "
            f"{self.nombre} | "
            f"Producto: {self.id_producto} | "
            f"Factor: {self.cantidad_base}>"
        )
