from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    Boolean,
    TIMESTAMP,
    ForeignKey,
    Computed
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class Proveedor(Base):
    __tablename__ = "proveedores"

    id_proveedor = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    nombre = Column(
        String(150),
        nullable=False
    )

    nit = Column(String(50))
    telefono = Column(String(50))
    correo = Column(String(100))
    direccion = Column(String(150))
    ciudad = Column(String(100))
    pais = Column(String(100))

    observaciones = Column(Text)

    activo = Column(
        Boolean,
        nullable=False,
        default=True
    )

    fecha_creacion = Column(
        TIMESTAMP,
        server_default=func.now()
    )

    # NULL: proveedor de productos.
    # Con valor: tercero de la caja indicada (Recargas o Chance).
    id_caja_tercero = Column(
        Integer,
        ForeignKey("cajas.id_caja"),
        nullable=True
    )

    # Garantiza un único tercero activo por caja.
    id_caja_tercero_activo = Column(
        Integer,
        Computed(
            "CASE WHEN activo = TRUE THEN id_caja_tercero ELSE NULL END",
            persisted=True
        ),
        unique=True
    )

    caja_tercero = relationship("Caja")

    compras = relationship(
        "Compra",
        back_populates="proveedor"
    )

    productos_relacionados = relationship(
        "ProveedorProducto",
        back_populates="proveedor",
        cascade="all, delete-orphan"
    )