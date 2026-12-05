from datetime import datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, Field


class GastoCreate(BaseModel):
    descripcion: str = Field(min_length=1, max_length=255)
    monto: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    id_metodo: int
    # Generada por el cliente: un reintento con la misma clave no duplica el gasto.
    clave_operacion: Optional[str] = Field(default=None, min_length=8, max_length=80)


class GastoAnular(BaseModel):
    motivo: str = Field(min_length=3, max_length=255)


class GastoResponse(BaseModel):
    id_gasto: int
    fecha: Optional[datetime] = None
    descripcion: str
    monto: Decimal
    id_metodo: int
    metodo: Optional[str] = None
    es_efectivo: bool
    id_usuario: int
    usuario: Optional[str] = None
    estado: str
    id_movimiento: int
    fecha_anulacion: Optional[datetime] = None
    usuario_anulacion: Optional[str] = None
    motivo_anulacion: Optional[str] = None


class TotalMetodoGasto(BaseModel):
    id_metodo: int
    metodo: str
    total: Decimal


class GastosListaResponse(BaseModel):
    total: int
    pagina: int
    limite: int
    # Suma de los gastos vigentes del filtro (sin anulados).
    total_monto: Decimal
    por_metodo: List[TotalMetodoGasto]
    items: List[GastoResponse]
