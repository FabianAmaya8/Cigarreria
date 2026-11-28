from pydantic import BaseModel, Field, model_validator
from datetime import datetime
from decimal import Decimal
from typing import Optional, Literal, List


# ===========================
# Producto
# ===========================
class ProductoResponse(BaseModel):
    id_producto: int
    nombre: str
    descripcion: Optional[str] = None

    class Config:
        from_attributes = True


# ===========================
# Presentación
# ===========================
class PresentacionDeudaResponse(BaseModel):
    id_presentacion: int
    nombre: str
    cantidad_base: int
    codigo_barras: Optional[str] = None
    imagen: Optional[str] = None

    class Config:
        from_attributes = True


# ===========================
# Detalle de deuda
# ===========================
class DetalleDeudaResponse(BaseModel):
    id_detalle_deuda: int
    id_producto: int
    id_presentacion: int
    cantidad: int
    factor_conversion: int
    cantidad_base: int
    precio_unitario: Decimal
    subtotal: Decimal
    producto: ProductoResponse
    presentacion: Optional[PresentacionDeudaResponse] = None

    class Config:
        from_attributes = True


# ===========================
# Conceptos y abonos de la deuda
# ===========================
class ConceptoDeudaResponse(BaseModel):
    id_concepto: int
    tipo: Literal["recarga", "chance", "adicional"]
    descripcion: Optional[str] = None
    valor: Decimal


class AbonoDeudaResponse(BaseModel):
    id_pago: int
    fecha: datetime
    id_metodo: int
    metodo: str
    # 'pago' = dinero recibido; 'vuelto' = vueltas en efectivo entregadas
    # cuando el pago se recibió por otro método.
    tipo: Literal["pago", "vuelto"]
    monto: Decimal
    id_usuario: int
    usuario_nombre: Optional[str] = None
    observaciones: Optional[str] = None


# ===========================
# Deuda
# ===========================
class DeudaDetalleResponse(BaseModel):
    id_deuda: int
    id_usuario: int
    usuario_nombre: str
    usuario_usuario: str
    fecha: datetime
    # total = total original (nunca cambia); saldo = pendiente.
    total: Decimal
    saldo: Decimal
    estado: str
    observaciones: Optional[str] = None
    detalles: List[DetalleDeudaResponse]
    conceptos: List[ConceptoDeudaResponse] = []
    abonos: List[AbonoDeudaResponse] = []

    class Config:
        from_attributes = True


class DeudaBase(BaseModel):
    id_usuario: int
    total: Decimal
    saldo: Decimal
    estado: Literal["pendiente", "pagada", "parcial"] = "pendiente"
    observaciones: Optional[str] = None


class DeudaResponse(DeudaBase):
    id_deuda: int
    fecha: datetime

    class Config:
        from_attributes = True


class DeudaResponseWithUser(DeudaResponse):
    usuario_nombre: str
    usuario_usuario: str


# ===========================
# Pagos de deuda
# ===========================
class PagoMetodo(BaseModel):
    id_metodo: int
    monto: Decimal


class PagoDeudaCreate(BaseModel):
    """
    Abono a una deuda. Se envía lo que entrega la persona: una lista de
    pagos por método o, por compatibilidad, un único monto e id_metodo.
    clave_operacion (opcional) evita registrar dos veces el mismo abono
    si la petición se reintenta.
    """
    pagos: Optional[List[PagoMetodo]] = None
    monto: Optional[Decimal] = None
    id_metodo: Optional[int] = None
    observaciones: Optional[str] = None
    clave_operacion: Optional[str] = Field(default=None, max_length=80)

    @model_validator(mode="after")
    def validar_forma_de_pago(self):
        if self.pagos:
            return self

        if self.monto is None or self.id_metodo is None:
            raise ValueError("Debe enviar 'pagos' o 'monto' e 'id_metodo'")

        self.pagos = [PagoMetodo(id_metodo=self.id_metodo, monto=self.monto)]
        return self


class PagoDeudaResponse(BaseModel):
    id_deuda: int
    # Valor aplicado a la deuda (como máximo, el saldo pendiente).
    monto_pagado: Decimal
    # Dinero entregado por la persona.
    total_recibido: Decimal
    saldo_restante: Decimal
    estado: Literal["pendiente", "parcial", "pagada"]
    fecha_pago: datetime
    # Calculadas para el frontend; no se guardan.
    vueltas: Decimal = Decimal("0")