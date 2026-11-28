from typing import Optional

from sqlalchemy.orm import Session

from app.core.tiempo import ahora_utc
from app.models.movimientos_inventario import MovimientoInventario


# ===========================
# Registrar movimiento de inventario
# ===========================
def registrar_movimiento_inventario(
    db: Session,
    id_producto: int,
    tipo: str,  # 'entrada' | 'salida' | 'ajuste' | 'transferencia' | 'apertura' | 'consumo_propio'
    cantidad: int,
    id_usuario: int,
    motivo: str,
    id_almacen_origen: Optional[int] = None,
    id_almacen_destino: Optional[int] = None,
    id_detalle_compra: Optional[int] = None,
    commit: bool = True,
    id_presentacion: Optional[int] = None,
    cantidad_presentacion: Optional[int] = None,
    factor_conversion: int = 1,
    tipo_stock: str = "suelto",
    id_presentacion_destino: Optional[int] = None,
    cantidad_destino: Optional[int] = None,
):
    """
    cantidad: unidades base movidas.
    id_presentacion / cantidad_presentacion / factor_conversion: la
    presentación con la que se hizo el movimiento y su factor histórico.
    id_presentacion_destino / cantidad_destino: presentación resultante
    (descomposición al recibir o apertura).
    """
    movimiento = MovimientoInventario(
        id_producto=id_producto,
        id_presentacion=id_presentacion,
        id_detalle_compra=id_detalle_compra,
        tipo=tipo,
        cantidad=cantidad,
        cantidad_presentacion=cantidad_presentacion,
        factor_conversion=factor_conversion,
        tipo_stock=tipo_stock,
        id_presentacion_destino=id_presentacion_destino,
        cantidad_destino=cantidad_destino,
        id_almacen_origen=id_almacen_origen,
        id_almacen_destino=id_almacen_destino,
        motivo=motivo,
        id_usuario=id_usuario,
        fecha=ahora_utc()
    )

    db.add(movimiento)
    if commit:
        db.commit()
        db.refresh(movimiento)
    else:
        db.flush()

    return movimiento
