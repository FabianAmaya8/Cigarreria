from pydantic import BaseModel, Field
from typing import Optional, List


# ===========================
# Categorías
# ===========================
class CategoriaBase(BaseModel):
    nombre: str
    descripcion: Optional[str] = None


class CategoriaCreate(CategoriaBase):
    pass


class CategoriaUpdate(BaseModel):
    nombre: Optional[str] = None
    descripcion: Optional[str] = None


class CategoriaResponse(CategoriaBase):
    id_categoria: int

    class Config:
        from_attributes = True


# ===========================
# Marcas
# ===========================
class MarcaBase(BaseModel):
    nombre: str
    id_categoria: int


class MarcaCreate(MarcaBase):
    pass


class MarcaUpdate(BaseModel):
    nombre: Optional[str] = None
    id_categoria: Optional[int] = None


class MarcaResponse(BaseModel):
    id_marca: int
    nombre: str
    categoria: Optional[CategoriaResponse] = None

    class Config:
        from_attributes = True


# ===========================
# Presentaciones de productos
# ===========================
class PresentacionProductoBase(BaseModel):
    nombre: str
    cantidad_base: int = 1
    precio_venta: float
    codigo_barras: Optional[str] = None
    imagen: Optional[str] = None
    es_unidad_base: bool = False
    permite_compra: bool = True
    permite_venta: bool = True
    activo: bool = True
    # Reglas de presentación (REGLAS.md §5).
    id_presentacion_destino: Optional[int] = None
    apertura_automatica: bool = False
    descomponer_al_recibir: bool = False
    permite_armar_con_sueltas: bool = False


class PresentacionProductoCreate(PresentacionProductoBase):
    pass


class PresentacionProductoUpdate(BaseModel):
    nombre: Optional[str] = None
    cantidad_base: Optional[int] = None
    precio_venta: Optional[float] = None
    codigo_barras: Optional[str] = None
    imagen: Optional[str] = None
    es_unidad_base: Optional[bool] = None
    permite_compra: Optional[bool] = None
    permite_venta: Optional[bool] = None
    activo: Optional[bool] = None


class PresentacionProductoResponse(PresentacionProductoBase):
    id_presentacion: int
    id_producto: int

    class Config:
        from_attributes = True


# ===========================
# Productos
# ===========================
class ProductoBase(BaseModel):
    nombre: str
    descripcion: Optional[str] = None
    stock_minimo: int
    unidad_medida: str
    activo: bool = True
    id_marca: int


class ProductoCreate(ProductoBase):
    presentaciones: List[PresentacionProductoCreate] = Field(default_factory=list)


class ProductoUpdate(BaseModel):
    nombre: Optional[str] = None
    descripcion: Optional[str] = None
    stock_minimo: Optional[int] = None
    unidad_medida: Optional[str] = None
    activo: Optional[bool] = None
    id_marca: Optional[int] = None


# ===========================
# Producto para el personal: stock desglosado por almacén y presentación
# ===========================
class ExistenciaPresentacion(BaseModel):
    id_almacen: int
    nombre_almacen: Optional[str] = None
    # Unidades sueltas si es la unidad base; unidades selladas si no.
    cantidad: int


class PresentacionDetalleResponse(PresentacionProductoResponse):
    existencias: List[ExistenciaPresentacion] = Field(default_factory=list)
    total_presentacion: int = 0
    # Se podría vender una unidad ahora (mismas reglas del POS).
    disponible: bool = False


class StockAlmacen(BaseModel):
    id_almacen: int
    nombre_almacen: Optional[str] = None
    id_inventario: Optional[int] = None
    sueltas: int
    # Sueltas + selladas convertidas a unidades base.
    total_base: int


class DetalleAlmacenProducto(BaseModel):
    id_inventario: int
    id_almacen: int
    nombre_almacen: Optional[str] = None
    stock: int


class ProductoDetalleResponse(BaseModel):
    id_producto: int
    nombre: str
    descripcion: Optional[str] = None
    stock_minimo: int
    unidad_medida: Optional[str] = None
    activo: bool
    id_marca: int
    marca: Optional[MarcaResponse] = None
    # Total en unidades base (sueltas + selladas convertidas).
    stock_actual: int
    bajo_minimo: bool
    stock_por_almacen: List[StockAlmacen] = Field(default_factory=list)
    presentaciones: List[PresentacionDetalleResponse] = Field(default_factory=list)
    # Compatibilidad: filas de inventario con sus unidades sueltas.
    detalle_por_almacen: List[DetalleAlmacenProducto] = Field(default_factory=list)


# ===========================
# Producto para el cliente (catálogo): sin cantidades ni costos
# ===========================
class PresentacionCatalogoResponse(BaseModel):
    id_presentacion: int
    nombre: str
    cantidad_base: int
    precio_venta: float
    imagen: Optional[str] = None
    es_unidad_base: bool = False
    disponible: bool


class ProductoCatalogoResponse(BaseModel):
    id_producto: int
    nombre: str
    descripcion: Optional[str] = None
    marca: Optional[MarcaResponse] = None
    presentaciones: List[PresentacionCatalogoResponse] = Field(default_factory=list)
        