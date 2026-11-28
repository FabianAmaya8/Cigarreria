
from sqlalchemy import (
    Column,
    Integer,
    ForeignKeyConstraint,
    UniqueConstraint,
    CheckConstraint
)
from sqlalchemy.orm import relationship

from app.database import Base


class InventarioPresentacion(Base):
    __tablename__ = "inventario_presentaciones"

    id_inventario_presentacion = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    id_inventario = Column(
        Integer,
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

    cantidad_sellada = Column(
        Integer,
        nullable=False,
        default=0
    )

    __table_args__ = (
        UniqueConstraint(
            "id_inventario",
            "id_presentacion",
            name="uq_inventario_presentacion"
        ),
        CheckConstraint(
            "cantidad_sellada >= 0",
            name="chk_cantidad_sellada"
        ),
        ForeignKeyConstraint(
            ["id_inventario", "id_producto"],
            [
                "inventario.id_inventario",
                "inventario.id_producto"
            ],
            name="fk_inv_presentacion_inventario"
        ),
        ForeignKeyConstraint(
            ["id_presentacion", "id_producto"],
            [
                "presentaciones_producto.id_presentacion",
                "presentaciones_producto.id_producto"
            ],
            name="fk_inv_presentacion_producto"
        ),
    )

    inventario = relationship(
        "Inventario",
        primaryjoin=(
            "and_("
            "InventarioPresentacion.id_inventario == Inventario.id_inventario, "
            "InventarioPresentacion.id_producto == Inventario.id_producto"
            ")"
        ),
        foreign_keys="[InventarioPresentacion.id_inventario, InventarioPresentacion.id_producto]",
        viewonly=True
    )

    presentacion = relationship(
        "PresentacionProducto",
        primaryjoin=(
            "and_("
            "InventarioPresentacion.id_presentacion == PresentacionProducto.id_presentacion, "
            "InventarioPresentacion.id_producto == PresentacionProducto.id_producto"
            ")"
        ),
        foreign_keys="[InventarioPresentacion.id_presentacion, InventarioPresentacion.id_producto]",
        viewonly=True
    )

    def __repr__(self):
        return (
            f"<InventarioPresentacion "
            f"Presentacion: {self.id_presentacion} | "
            f"Selladas: {self.cantidad_sellada}>"
        )
