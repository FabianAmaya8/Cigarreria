from typing import Optional

from pydantic import BaseModel, EmailStr, Field


# ---------------------------------------------------------
# Esquema para ver información del usuario
# ---------------------------------------------------------
class UsuarioPerfilResponse(BaseModel):
    id_usuario: int
    nombre: str
    usuario: str
    correo: Optional[str] = None
    rol: int
    imagen: Optional[str] = None  # URL o nombre de archivo
    debe_cambiar_contrasena: bool = False

    class Config:
        from_attributes = True  # (Pydantic v2)


# ---------------------------------------------------------
# Esquema para actualizar datos personales
# ---------------------------------------------------------
class UsuarioPerfilUpdate(BaseModel):
    nombre: Optional[str] = Field(default=None, min_length=1, max_length=100)
    usuario: Optional[str] = Field(default=None, min_length=3, max_length=50)
    correo: Optional[EmailStr] = None


# ---------------------------------------------------------
# Esquema para cambiar contraseña
# (la actual puede ser corta: la contraseña inicial es el nombre de usuario)
# ---------------------------------------------------------
class CambiarPassword(BaseModel):
    actual: str = Field(min_length=1, max_length=72)
    nueva: str = Field(min_length=8, max_length=72)


# ---------------------------------------------------------
# Esquema para respuesta de imagen
# ---------------------------------------------------------
class ImagenResponse(BaseModel):
    mensaje: str
    imagen: str