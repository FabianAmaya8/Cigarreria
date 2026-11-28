from pydantic import BaseModel, EmailStr
from typing import Optional

class UserCreate(BaseModel):
    nombre: str
    usuario: str
    contrasena: str
    # Opcional (REGLAS.md §4).
    correo: Optional[EmailStr] = None
    imagen: Optional[str] = None

class UserResponse(BaseModel):
    id_usuario: int
    nombre: str
    usuario: str
    correo: Optional[str] = None
    rol: int
    activo: bool

    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str
    redirect: str
