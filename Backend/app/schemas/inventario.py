from pydantic import BaseModel, Field
from typing import Optional, List


# ===========================
# Inventario
# ===========================
class InventarioBase(BaseModel):
    id_almacen: int
    id_producto: int
    stock: int


class InventarioCreate(InventarioBase):
    pass


class InventarioUpdate(BaseModel):
    stock: Optional[int] = None


# ===========================
# Presentaciones selladas
# ===========================
class InventarioPresentacionResponse(BaseModel):
    id_presentacion: int
    nombre_presentacion: str
    cantidad_base: int
    cantidad_sellada: int
    codigo_barras: Optional[str] = None
    imagen: Optional[str] = None

    class Config:
        from_attributes = True


# ===========================
# Respuesta de inventario
# ===========================
class InventarioResponse(BaseModel):
    id_inventario: int
    id_almacen: int
    nombre_almacen: str
    id_producto: int
    nombre_producto: str
    stock: int
    presentaciones_selladas: List[InventarioPresentacionResponse] = Field(default_factory=list)

    class Config:
        from_attributes = True


# ===========================
# Stock total por producto
# ===========================
class ProductoStockResponse(BaseModel):
    id_producto: int
    nombre: str
    stock_suelto: int
    stock_total: int
    detalle_por_almacen: List[InventarioResponse] = Field(default_factory=list)

    class Config:
        from_attributes = True


# ===========================
# Transferencias
# ===========================
class TransferenciaRequest(BaseModel):
    id_producto: int
    id_almacen_origen: int
    id_almacen_destino: int
    cantidad: int