from pydantic import BaseModel, ConfigDict


class AlmacenResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_almacen: int
    nombre: str
    activo: bool
