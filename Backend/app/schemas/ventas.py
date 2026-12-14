from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel


class VentaPagoResumen(BaseModel):
    metodo: str
    monto: float


class VentaListaItem(BaseModel):
    id_venta: int
    fecha: Optional[datetime] = None
    total: float
    estado: Optional[str] = None
    id_usuario: Optional[int] = None
    usuario: Optional[str] = None
    # Foto del usuario que registró la venta.
    imgUsuario: Optional[str] = None
    # Unidades vendidas por presentación (suma de cantidades).
    unidades: int
    # Hasta 3 imágenes distintas de lo vendido (miniaturas del historial).
    imagenes: List[str] = []
    # Conceptos distintos de productos: recarga, chance, adicional.
    conceptos: List[str]
    # Pagos registrados por método (tipo 'pago') y vueltas en efectivo (tipo 'vuelto').
    pagos: List[VentaPagoResumen]
    vueltas: float
    # Solo con ?incluir_detalle=true: el mismo detalle de GET /api/ventas/{id}.
    detalle: Optional["VentaDetalleResponse"] = None


class VentasListaResponse(BaseModel):
    total: int
    pagina: int
    limite: int
    # Suma de los totales de todas las ventas que cumplen el filtro.
    suma_total: float
    items: List[VentaListaItem]


class VentaDetalleLinea(BaseModel):
    id_detalle_venta: int
    id_producto: Optional[int] = None
    producto: Optional[str] = None
    id_presentacion: Optional[int] = None
    presentacion: Optional[str] = None
    imagen: Optional[str] = None
    cantidad: int
    factor_conversion: int
    cantidad_base: Optional[int] = None
    precio_unitario: float
    subtotal: float


class VentaDetalleConcepto(BaseModel):
    id_concepto: int
    tipo: str
    descripcion: Optional[str] = None
    valor: float
    caja: Optional[str] = None


class VentaDetallePago(BaseModel):
    id_pago: int
    tipo: str
    metodo: Optional[str] = None
    monto: float
    fecha: Optional[datetime] = None
    observaciones: Optional[str] = None


class VentaDetalleResponse(BaseModel):
    id_venta: int
    fecha: Optional[datetime] = None
    total: float
    estado: Optional[str] = None
    observaciones: Optional[str] = None
    id_usuario: Optional[int] = None
    usuario: Optional[str] = None
    detalles: List[VentaDetalleLinea]
    conceptos: List[VentaDetalleConcepto]
    pagos: List[VentaDetallePago]
    # Suma de las filas 'pago' (con F1 puede ser el neto).
    total_pagado: float
    # Vueltas entregadas (ventas.vueltas).
    vueltas: float
    # Dinero entregado por el cliente = total + vueltas.
    total_recibido: float


# Resuelve la referencia adelantada de VentaListaItem.detalle.
VentaListaItem.model_rebuild()
