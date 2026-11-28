"""
Estadísticas de productos.

    - Las cantidades se expresan en UNIDADES BASE (cantidad_base), para no
      mezclar presentaciones distintas (p. ej. unidades y six packs).
    - La imagen y el código de barras están en las presentaciones: se usa
      la imagen de la presentación base del producto.
    - Stock actual = unidades sueltas + unidades selladas convertidas a
      unidades base, en todos los almacenes.
"""
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.detalle_venta import DetalleVenta
from app.models.inventario import Inventario
from app.models.inventario_presentaciones import InventarioPresentacion
from app.models.presentaciones_producto import PresentacionProducto
from app.models.productos import Producto
from app.schemas.estadisticas import ProductoEstadistica, ProductoStock

router = APIRouter(
    prefix="/api/estadisticas",
    tags=["Estadisticas"]
)


def _consulta_ventas(db: Session, solo_con_ventas: bool):
    """Ventas por producto: unidades base vendidas e ingresos."""
    unidades = func.coalesce(func.sum(DetalleVenta.cantidad_base), 0)
    ingresos = func.coalesce(func.sum(DetalleVenta.subtotal), 0)

    consulta = (
        db.query(
            Producto.id_producto,
            Producto.nombre,
            PresentacionProducto.imagen,
            unidades.label("total_vendido"),
            ingresos.label("ingresos"),
        )
        .outerjoin(
            PresentacionProducto,
            PresentacionProducto.id_producto_base == Producto.id_producto,
        )
    )

    if solo_con_ventas:
        consulta = consulta.join(DetalleVenta, DetalleVenta.id_producto == Producto.id_producto)
    else:
        consulta = consulta.outerjoin(DetalleVenta, DetalleVenta.id_producto == Producto.id_producto)

    consulta = consulta.group_by(Producto.id_producto, Producto.nombre, PresentacionProducto.imagen)

    return consulta, unidades, ingresos


def _serializar(resultados) -> List[ProductoEstadistica]:
    return [
        ProductoEstadistica(
            id_producto=r.id_producto,
            nombre=r.nombre,
            imagen=r.imagen,
            total_vendido=int(r.total_vendido or 0),
            ingresos=float(r.ingresos or 0),
        )
        for r in resultados
    ]


# ===============================
# Productos más vendidos
# ===============================
@router.get("/mas_vendidos", response_model=List[ProductoEstadistica])
def get_productos_mas_vendidos(
    limit: int = Query(..., gt=0, description="Número de productos a mostrar"),
    db: Session = Depends(get_db)
):
    consulta, unidades, _ = _consulta_ventas(db, solo_con_ventas=True)
    resultados = consulta.order_by(unidades.desc()).limit(limit).all()

    if not resultados:
        raise HTTPException(status_code=404, detail="No hay ventas registradas")

    return _serializar(resultados)


# ===============================
# Productos con más ingresos
# ===============================
@router.get("/mas_ingresos", response_model=List[ProductoEstadistica])
def get_productos_mas_ingresos(
    limit: int = Query(..., gt=0, description="Número de productos a mostrar"),
    db: Session = Depends(get_db)
):
    consulta, _, ingresos = _consulta_ventas(db, solo_con_ventas=True)
    resultados = consulta.order_by(ingresos.desc()).limit(limit).all()

    if not resultados:
        raise HTTPException(status_code=404, detail="No hay ingresos registrados")

    return _serializar(resultados)


# ===============================
# Productos menos vendidos
# ===============================
@router.get("/menos_vendidos", response_model=List[ProductoEstadistica])
def get_productos_menos_vendidos(
    limit: int = Query(..., gt=0, description="Número de productos a mostrar"),
    db: Session = Depends(get_db)
):
    consulta, unidades, _ = _consulta_ventas(db, solo_con_ventas=False)
    resultados = (
        consulta
        .filter(Producto.activo.is_(True))
        .order_by(unidades.asc())
        .limit(limit)
        .all()
    )

    if not resultados:
        raise HTTPException(status_code=404, detail="No hay productos registrados")

    return _serializar(resultados)


# ===============================
# Productos con menos stock
# ===============================
@router.get("/menos_stock", response_model=List[ProductoStock])
def get_productos_menos_stock(
    limit: int = Query(..., gt=0, description="Número de productos a mostrar"),
    db: Session = Depends(get_db)
):
    sueltas = (
        db.query(
            Inventario.id_producto.label("id_producto"),
            func.coalesce(func.sum(Inventario.stock), 0).label("unidades"),
        )
        .group_by(Inventario.id_producto)
        .subquery()
    )

    selladas = (
        db.query(
            InventarioPresentacion.id_producto.label("id_producto"),
            func.coalesce(
                func.sum(InventarioPresentacion.cantidad_sellada * PresentacionProducto.cantidad_base),
                0,
            ).label("unidades"),
        )
        .join(
            PresentacionProducto,
            PresentacionProducto.id_presentacion == InventarioPresentacion.id_presentacion,
        )
        .group_by(InventarioPresentacion.id_producto)
        .subquery()
    )

    stock_actual = func.coalesce(sueltas.c.unidades, 0) + func.coalesce(selladas.c.unidades, 0)

    resultados = (
        db.query(
            Producto.id_producto,
            Producto.nombre,
            PresentacionProducto.imagen,
            Producto.stock_minimo,
            stock_actual.label("stock_actual"),
        )
        .outerjoin(PresentacionProducto, PresentacionProducto.id_producto_base == Producto.id_producto)
        .outerjoin(sueltas, sueltas.c.id_producto == Producto.id_producto)
        .outerjoin(selladas, selladas.c.id_producto == Producto.id_producto)
        .filter(Producto.activo.is_(True))
        .order_by(stock_actual.asc())
        .limit(limit)
        .all()
    )

    if not resultados:
        raise HTTPException(status_code=404, detail="No hay productos registrados")

    return [
        ProductoStock(
            id_producto=r.id_producto,
            nombre=r.nombre,
            imagen=r.imagen,
            stock_minimo=r.stock_minimo or 0,
            stock_actual=int(r.stock_actual or 0),
        )
        for r in resultados
    ]
