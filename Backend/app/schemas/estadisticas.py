from pydantic import BaseModel
from typing import Optional


# ===========================
# Productos vendidos
# ===========================
class ProductoEstadistica(BaseModel):
    id_producto: int
    id_presentacion: Optional[int] = None
    nombre: str
    nombre_presentacion: Optional[str] = None
    imagen: Optional[str] = None
    total_vendido: int
    ingresos: float

    class Config:
        from_attributes = True


# ===========================
# Productos con stock bajo
# ===========================
class ProductoStock(BaseModel):
    id_producto: int
    nombre: str
    imagen: Optional[str] = None
    stock_minimo: int
    # Unidades base: sueltas + selladas convertidas.
    stock_actual: int = 0

    class Config:
        from_attributes = True