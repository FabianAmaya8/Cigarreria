
from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    Boolean,
    ForeignKey
)
from sqlalchemy.orm import relationship

from app.database import Base


class Producto(Base):
    __tablename__ = "productos"

    id_producto = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    nombre = Column(
        String(150),
        nullable=False
    )

    descripcion = Column(Text)

    id_marca = Column(
        Integer,
        ForeignKey("marcas.id_marca")
    )

    stock_minimo = Column(
        Integer,
        default=0
    )

    unidad_medida = Column(
        String(50)
    )

    activo = Column(
        Boolean,
        default=True
    )

    marca = relationship(
        "Marca",
        back_populates="productos"
    )

    presentaciones = relationship(
        "PresentacionProducto",
        back_populates="producto"
    )

    detalles_compra = relationship(
        "DetalleCompra",
        back_populates="producto"
    )

    inventarios = relationship(
        "Inventario",
        back_populates="producto"
    )

    movimientos_inventario = relationship(
        "MovimientoInventario",
        back_populates="producto"
    )

    proveedores_relacionados = relationship(
        "ProveedorProducto",
        back_populates="producto",
        cascade="all, delete-orphan"
    )

    def __repr__(self):
        return (
            f"<Producto "
            f"{self.nombre} | "
            f"ID: {self.id_producto}>"
        )
