from datetime import datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, Field


# ===========================
# Pago a tercero
# ===========================
class PagoTerceroCreate(BaseModel):
    """
    Pago a un tercero de Recargas o Chance. Sin método de pago: solo se
    registra el egreso de la caja del tercero. El importe es el que
    indica la plataforma del tercero.
    """
    id_proveedor: int
    monto: Decimal = Field(gt=0)
    observaciones: Optional[str] = None
    # Opcional: evita registrar dos veces el mismo pago si se reintenta.
    clave_operacion: Optional[str] = Field(default=None, max_length=80)


class PagoTerceroResponse(BaseModel):
    id_movimiento: int
    fecha: datetime
    id_caja: int
    id_proveedor: int
    tercero: Optional[str] = None
    monto: Decimal
    id_usuario: int
    usuario_nombre: Optional[str] = None
    # Foto del usuario que registró el pago.
    imgUsuario: Optional[str] = None
    observaciones: Optional[str] = None


# ===========================
# Resumen por caja
# ===========================
class TerceroResumen(BaseModel):
    id_proveedor: int
    nombre: str


class ResumenTerceroCajaResponse(BaseModel):
    id_caja: int
    caja: str
    saldo_caja: Decimal
    tercero_activo: Optional[TerceroResumen] = None
    # Recargas o chance cobrados (ventas y deudas).
    generado: Decimal
    # Pagos a terceros de la caja (sin reversiones).
    pagado: Decimal
    # generado - pagado (informativo).
    pendiente: Decimal


class ResumenTercerosResponse(BaseModel):
    desde: Optional[str] = None
    hasta: Optional[str] = None
    cajas: List[ResumenTerceroCajaResponse]
