
from sqlalchemy import (
    Column,
    Integer,
    ForeignKey,
    UniqueConstraint
)
from sqlalchemy.orm import relationship

from app.database import Base


class Inventario(Base):
    __tablename__ = "inventario"

    id_inventario = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    id_almacen = Column(
        Integer,
        ForeignKey("almacenes.id_almacen")
    )

    id_producto = Column(
        Integer,
        ForeignKey("productos.id_producto")
    )

    stock = Column(
        Integer,
        default=0
    )

    __table_args__ = (
        UniqueConstraint(
            "id_almacen",
            "id_producto",
            name="uq_inventario_almacen_producto"
        ),
        UniqueConstraint(
            "id_inventario",
            "id_producto",
            name="uq_inventario_id_producto"
        ),
    )

    almacen = relationship("Almacen")

    producto = relationship(
        "Producto",
        back_populates="inventarios"
    )

    presentaciones_selladas = relationship(
        "InventarioPresentacion",
        primaryjoin=(
            "and_("
            "Inventario.id_inventario == InventarioPresentacion.id_inventario, "
            "Inventario.id_producto == InventarioPresentacion.id_producto"
            ")"
        ),
        foreign_keys="[InventarioPresentacion.id_inventario, InventarioPresentacion.id_producto]",
        viewonly=True
    )

    @property
    def stock_total_equivalente(self):
        total = self.stock or 0

        for existencia in self.presentaciones_selladas:
            if existencia.presentacion:
                total += (
                    existencia.cantidad_sellada
                    * existencia.presentacion.cantidad_base
                )

        return total
