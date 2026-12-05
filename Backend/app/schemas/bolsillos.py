from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Literal
from datetime import datetime, date
from decimal import Decimal


# ===========================
# Bolsillo
# ===========================
class BolsilloBase(BaseModel):
    nombre: str
    descripcion: Optional[str] = None
    color: Optional[str] = None
    icono: Optional[str] = None


class BolsilloCreate(BolsilloBase):
    saldo_actual: Decimal = Decimal("0")


class BolsilloUpdate(BaseModel):
    nombre: Optional[str] = None
    descripcion: Optional[str] = None
    color: Optional[str] = None
    icono: Optional[str] = None


class BolsilloResponse(BolsilloBase):
    id_bolsillo: int
    saldo_actual: Decimal
    activo: bool
    fecha_creacion: datetime

    class Config:
        from_attributes = True


# ===========================
# Movimientos
# ===========================
class MovimientoBolsilloCreate(BaseModel):
    id_bolsillo: int
    id_caja: int
    monto: Decimal
    tipo: Literal["entrada", "salida"]
    motivo: Optional[str] = None


class PagoBolsilloCreate(BaseModel):
    id_bolsillo: int
    id_caja: int
    monto: Decimal
    motivo: Optional[str] = None


class MovimientoBolsilloResponse(BaseModel):
    id_movimiento: int
    id_bolsillo: int
    nombre_bolsillo: str
    id_usuario: int
    nombre_usuario: str
    tipo: Literal["entrada", "salida", "pago"]
    monto: Decimal
    motivo: Optional[str]
    fecha: datetime

    class Config:
        from_attributes = True


# ===========================
# Cierre por turno
# ===========================
class EfectivoContado(BaseModel):
    """
    Efectivo físico contado en cada caja (solo efectivo). Cada caja es
    opcional (None = sin contar); debe venir al menos una.
    """
    principal: Optional[Decimal] = Field(default=None, ge=0)
    recargas: Optional[Decimal] = Field(default=None, ge=0)
    chance: Optional[Decimal] = Field(default=None, ge=0)


class CierreTurnoCreate(BaseModel):
    """
    Cierre de turno.
    - Ambos turnos: conteo físico opcional por caja.
    - noche: además, envío opcional desde Principal (monto global,
      efectivo o digital).
    """
    turno: Literal["manana", "noche"]
    monto_envio_bolsillos: Decimal = Field(default=Decimal("0"), ge=0)
    efectivo_contado: Optional[EfectivoContado] = None
    observaciones: Optional[str] = None


class ArqueoCajaResponse(BaseModel):
    id_caja: int
    caja: str
    saldo_apertura: Decimal
    entradas: Decimal
    salidas: Decimal
    # Saldo contable teórico al cierre.
    saldo_teorico: Decimal
    enviado_bolsillos: Decimal
    # Saldo con el que continúa la caja.
    saldo_final: Decimal
    # Efectivo físico contado (informativo, no comparable con el saldo).
    efectivo_contado: Optional[Decimal] = None


class CierreMetodoPagoResponse(BaseModel):
    id_metodo_pago: int
    nombre: str
    total_recibido: Decimal
    total_vueltas: Decimal
    total: Decimal


class EfectivoCierreResponse(BaseModel):
    efectivo_inicial: Decimal
    entradas: Decimal
    salidas: Decimal
    estimado: Decimal
    contado_total: Optional[Decimal] = None
    # contado_total - estimado (informativa; no modifica saldos).
    diferencia: Optional[Decimal] = None
    # Turno en curso: gastos en efectivo netos (ya incluidos en salidas).
    gastos: Optional[Decimal] = None


class CierreTurnoResponse(BaseModel):
    id_cierre: int
    turno: Literal["manana", "noche"]
    fecha: date
    periodo_desde: Optional[datetime] = None
    periodo_hasta: datetime
    id_cierre_anterior: Optional[int] = None
    total_ventas: Decimal
    total_abonos: Decimal
    total_gastos: Decimal = Decimal("0")
    cantidad_a_dejar: Optional[Decimal] = None
    total_enviado_bolsillos: Decimal
    efectivo: EfectivoCierreResponse
    cajas: List[ArqueoCajaResponse]
    metodos_pago: List[CierreMetodoPagoResponse]
    id_usuario: int
    usuario_nombre: Optional[str] = None
    observaciones: Optional[str] = None
    fecha_cierre: Optional[datetime] = None


class CajaTurnoActual(BaseModel):
    id_caja: int
    caja: str
    saldo_apertura: Decimal
    entradas: Decimal
    salidas: Decimal
    saldo_teorico: Decimal
    saldo_actual: Decimal


class TurnoActualResponse(BaseModel):
    id_ultimo_cierre: Optional[int] = None
    turno_ultimo_cierre: Optional[str] = None
    periodo_desde: Optional[datetime] = None
    total_ventas: Decimal
    total_abonos: Decimal
    total_gastos: Decimal = Decimal("0")
    cajas: List[CajaTurnoActual]
    metodos_pago: List[CierreMetodoPagoResponse]
    efectivo: EfectivoCierreResponse
    disponible_bolsillos: Decimal


# ===========================
# Caja
# ===========================
class CajaResumen(BaseModel):
    id_caja: int
    nombre: str
    saldo_actual: Decimal


# ===========================
# Venta por producto
# ===========================
class VentaProductoResumen(BaseModel):
    id_producto: int
    id_presentacion: Optional[int] = None
    producto: str
    presentacion: Optional[str] = None
    imagen: Optional[str] = None
    marca: str
    cantidad: int
    total: Decimal


# ===========================
# Venta por marca
# ===========================
class VentaMarcaResumen(BaseModel):
    marca: str
    cantidad: int
    total: Decimal


# ===========================
# Venta por categoría
# ===========================
class VentaCategoriaResumen(BaseModel):
    categoria: str
    cantidad: int
    total: Decimal


# ===========================
# Venta de adicionales (agrupados por descripción)
# ===========================
class VentaAdicionalResumen(BaseModel):
    descripcion: str
    # Unidades: "3 × Tinto" cuenta 3; un adicional sin cantidad cuenta 1.
    cantidad: int
    # Número de registros agrupados.
    registros: int
    total: Decimal


# ===========================
# Respuesta cierre de día (rango)
# ===========================
class CierreDiaRangoResponse(BaseModel):
    desde: date
    hasta: date
    cajas: List[CajaResumen]
    ventas_por_producto: List[VentaProductoResumen]
    ventas_por_marca: List[VentaMarcaResumen]
    ventas_por_categoria: List[VentaCategoriaResumen]
    ventas_por_adicional: List[VentaAdicionalResumen] = []

    class Config:
        from_attributes = True