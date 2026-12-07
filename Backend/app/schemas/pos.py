from pydantic import BaseModel, Field, model_validator
from typing import List, Optional, Literal
from datetime import datetime


# ===========================
# Producto y presentación
# ===========================
class POSProducto(BaseModel):
    id_producto: int
    id_presentacion: int
    nombre: str
    nombre_presentacion: str
    cantidad_base: int
    codigo_barras: Optional[str] = None
    precio_unitario: float
    imagen: Optional[str] = None


# ===========================
# Artículos del carrito
# ===========================
class POSItem(BaseModel):
    producto: POSProducto
    cantidad: int
    subtotal: float


# ===========================
# Orden de mesa
# ===========================
class POSOrdenMesa(BaseModel):
    id_mesa: int
    productos: List[POSItem]
    total: float
    estado: Literal["abierta", "cerrada"] = "abierta"
    fecha_creacion: Optional[datetime] = None


# ===========================
# Cierre de mesa
# ===========================
class POSCerrarMesaResponse(BaseModel):
    id_mesa: int
    tipo: Literal["venta", "deuda", "cancelada"]
    id_registro: int
    # Total neto general (productos + adicionales + recargas + chance).
    total: float
    # Se conserva por compatibilidad; ya no hay una única caja afectada.
    caja_afectada: Optional[int] = None
    fecha: datetime
    # Valores por concepto: productos, adicionales, recargas, chance.
    cajas: dict[str, float]
    # Dinero entregado por el cliente y vueltas calculadas (no se guardan).
    total_recibido: Optional[float] = 0
    vueltas: Optional[float] = 0


class POSAbonoMesaResponse(POSCerrarMesaResponse):
    # True cuando el abono cubrió todo lo que quedaba y la mesa se cerró.
    mesa_cerrada: bool = False
    # Mesa con lo que queda por cobrar (None si se cerró).
    mesa: Optional[dict] = None


# ===========================
# Agregar producto
# ===========================
class POSAgregarProducto(BaseModel):
    # El lector agrega por código; la lista del POS, por presentación
    # (las presentaciones sin código también se venden: decisión A10).
    codigo_barras: Optional[str] = None
    id_presentacion: Optional[int] = None
    cantidad: int = 1
    id_almacen: Optional[int] = 2

    @model_validator(mode="after")
    def exige_codigo_o_presentacion(self):
        if not self.id_presentacion and not (self.codigo_barras or "").strip():
            raise ValueError("Indica el código de barras o la presentación")
        return self


# ===========================
# Editar producto del carrito
# ===========================
class POSEditarProducto(BaseModel):
    id_presentacion: int
    cantidad: int = 1
    id_almacen: Optional[int] = None


# ===========================
# Pagos
# ===========================
class POSPago(BaseModel):
    id_metodo: int
    monto: float


# ===========================
# Reservas de mesa
# ===========================
class POSReservaItem(BaseModel):
    id_presentacion: int
    cantidad: int


class POSReservaMesa(BaseModel):
    id_mesa: int
    productos: List[POSReservaItem]


# ===========================
# Cerrar mesa
# ===========================
class POSCerrarMesa(BaseModel):
    tipo: Literal["venta", "deuda", "cancelada"]

    observaciones: Optional[str] = None

    pagos: Optional[List[POSPago]] = Field(default_factory=list)

    id_usuario_deuda: Optional[int] = None


# ===========================
# Abono parcial de una mesa
# ===========================
class POSAbonoMesaProducto(BaseModel):
    id_presentacion: int
    id_almacen: int
    cantidad: int = Field(gt=0, le=9999)


class POSAbonoMesa(BaseModel):
    """
    Cobra una parte de la mesa: los productos (con la cantidad) y los
    conceptos elegidos se registran como una venta y salen de la mesa.
    """
    productos: List[POSAbonoMesaProducto] = Field(default_factory=list)
    # Identificadores de los conceptos en la mesa.
    recargas: List[int] = Field(default_factory=list)
    chance: List[int] = Field(default_factory=list)
    adicionales: List[int] = Field(default_factory=list)

    pagos: List[POSPago] = Field(min_length=1)
    observaciones: Optional[str] = None
    # Evita registrar dos veces el mismo abono por reintentos.
    clave_operacion: str = Field(min_length=8, max_length=64)

    @model_validator(mode="after")
    def exige_algo_que_cobrar(self):
        if not (self.productos or self.recargas or self.chance or self.adicionales):
            raise ValueError("Elige al menos un producto o concepto para abonar")
        return self


# ===========================
# Abonos de deuda
# ===========================
class POSAbonoDeuda(BaseModel):
    id_metodo: int
    monto: float
    observaciones: Optional[str] = None


# ===========================
# Estado de mesa
# ===========================
class POSMesaEstado(BaseModel):
    id_mesa: int
    total: float
    cantidad_items: int
    estado: Literal["abierta", "cerrada"]


# ===========================
# Recargas y chance
# ===========================
class POSAgregarDistinto(BaseModel):
    valor: float
    descripcion: Optional[str] = Field(default=None, max_length=255)


# Adicional: concepto de Principal que no es producto (p. ej. botella rota).
class POSAgregarAdicional(BaseModel):
    descripcion: str = Field(min_length=1, max_length=255)
    valor: float


class POSEditarDistinto(BaseModel):
    tipo: Literal["recarga", "chance", "adicional"]
    id_recarga: Optional[int] = None
    id_chance: Optional[int] = None
    id_adicional: Optional[int] = None
    valor: float
    descripcion: Optional[str] = Field(default=None, max_length=255)


# ===========================
# Métodos de pago
# ===========================
class MetodoPagoResponse(BaseModel):
    id_metodo: int
    nombre: str
    # Cuenta como efectivo físico (efectivo estimado del turno).
    es_efectivo: bool = False
    activo: bool = True

# ===========================
# Rondas de mesa
# ===========================
class POSRondaItem(BaseModel):
    id_presentacion: int
    cantidad: int = Field(gt=0, le=999)
    # Por defecto, Vitrinas.
    id_almacen: Optional[int] = None


# Adicional dentro de una ronda (p. ej. 3 tintos): no es producto ni mueve inventario.
class POSRondaAdicional(BaseModel):
    descripcion: str = Field(min_length=1, max_length=200)
    valor_unitario: float = Field(gt=0, le=10_000_000)
    cantidad: int = Field(gt=0, le=999)


class POSRegistrarRonda(BaseModel):
    productos: List[POSRondaItem] = Field(default_factory=list)
    adicionales: List[POSRondaAdicional] = Field(default_factory=list)
    # Generada por el cliente: un reintento con la misma clave no duplica la ronda.
    clave: Optional[str] = Field(default=None, max_length=64)

    @model_validator(mode="after")
    def validar_no_vacia(self):
        if not self.productos and not self.adicionales:
            raise ValueError("La ronda debe tener al menos un producto o un adicional")
        return self


# ===========================
# Apodo de mesa
# ===========================
class POSApodoMesa(BaseModel):
    apodo: Optional[str] = Field(default=None, max_length=40)
