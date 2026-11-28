
from sqlalchemy import (
    Column,
    Integer,
    Text,
    Enum,
    TIMESTAMP,
    ForeignKey
)
from sqlalchemy.orm import relationship

from app.database import Base


class MovimientoInventario(Base):
    __tablename__ = "movimientos_inventario"

    id_movimiento = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    id_producto = Column(
        Integer,
        ForeignKey("productos.id_producto"),
        nullable=False
    )

    id_presentacion = Column(
        Integer,
        ForeignKey("presentaciones_producto.id_presentacion"),
        nullable=True
    )

    id_detalle_compra = Column(
        Integer,
        ForeignKey("detalle_compra.id_detalle_compra"),
        nullable=True
    )

    tipo = Column(
        Enum(
            "entrada",
            "salida",
            "ajuste",
            "transferencia",
            "apertura",
            "consumo_propio",
            name="tipo_movimiento_inventario"
        )
    )

    cantidad = Column(
        Integer,
        nullable=False
    )

    cantidad_presentacion = Column(
        Integer,
        nullable=True
    )

    factor_conversion = Column(
        Integer,
        nullable=False,
        default=1
    )

    tipo_stock = Column(
        Enum(
            "suelto",
            "sellado",
            "conversion",
            name="tipo_stock_movimiento"
        ),
        nullable=False,
        default="suelto"
    )

    # Apertura o descomposición: presentación resultante y cantidad.
    id_presentacion_destino = Column(
        Integer,
        ForeignKey("presentaciones_producto.id_presentacion"),
        nullable=True
    )

    cantidad_destino = Column(
        Integer,
        nullable=True
    )

    id_almacen_origen = Column(
        Integer,
        ForeignKey("almacenes.id_almacen"),
        nullable=True
    )

    id_almacen_destino = Column(
        Integer,
        ForeignKey("almacenes.id_almacen"),
        nullable=True
    )

    motivo = Column(Text)

    fecha = Column(TIMESTAMP)

    id_usuario = Column(
        Integer,
        ForeignKey("usuarios.id_usuario"),
        nullable=True
    )

    producto = relationship(
        "Producto",
        back_populates="movimientos_inventario"
    )

    presentacion = relationship(
        "PresentacionProducto",
        back_populates="movimientos_inventario",
        foreign_keys=[id_presentacion]
    )

    presentacion_destino = relationship(
        "PresentacionProducto",
        foreign_keys=[id_presentacion_destino]
    )

    detalle_compra = relationship(
        "DetalleCompra",
        back_populates="movimientos_inventario"
    )

    almacen_origen = relationship(
        "Almacen",
        foreign_keys=[id_almacen_origen]
    )

    almacen_destino = relationship(
        "Almacen",
        foreign_keys=[id_almacen_destino]
    )

    usuario = relationship("Usuario")
