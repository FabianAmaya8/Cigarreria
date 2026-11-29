from typing import Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

# Letras, números, punto, guion y guion bajo. Sin '@' a propósito: el login
# busca por usuario O correo y no debe haber ambigüedad entre ambos.
PATRON_USUARIO = r"^[A-Za-z0-9._-]{3,50}$"


class UsuarioBase(BaseModel):
    nombre: str
    usuario: str
    correo: Optional[str] = None
    imagen: Optional[str] = None
    rol: Optional[int] = None
    activo: Optional[bool] = True


class UsuarioCreate(BaseModel):
    """
    Vendedor: solo envía nombre, usuario y correo (rol 3 y contraseña inicial
    = usuario los fija el backend; si envía rol distinto de 3 o contraseña -> 403).
    Administrador: puede indicar rol y contraseña.
    """
    nombre: str = Field(min_length=1, max_length=100)
    usuario: str = Field(pattern=PATRON_USUARIO)
    # Opcional (REGLAS.md §4).
    correo: Optional[EmailStr] = None
    rol: Optional[int] = None
    contrasena: Optional[str] = Field(default=None, min_length=8, max_length=72)
    forzar_cambio: Optional[bool] = None
    activo: bool = True


class UsuarioUpdate(BaseModel):
    """Las contraseñas NO se cambian aquí (ver PUT /{id}/password)."""
    model_config = ConfigDict(extra="forbid")

    nombre: Optional[str] = Field(default=None, min_length=1, max_length=100)
    usuario: Optional[str] = Field(default=None, pattern=PATRON_USUARIO)
    correo: Optional[EmailStr] = None
    rol: Optional[int] = None          # solo administrador
    activo: Optional[bool] = None


class UsuarioResetPassword(BaseModel):
    """Si no se envía nueva_contrasena se usa el nombre de usuario."""
    nueva_contrasena: Optional[str] = Field(default=None, min_length=8, max_length=72)
    forzar_cambio: bool = True


class RegistroAsociado(BaseModel):
    tabla: str
    columna: str
    descripcion: str
    cantidad: int


class UsuarioAsociacionesResponse(BaseModel):
    id_usuario: int
    usuario: str
    nombre: str
    rol: Optional[int] = None
    # Sin ningún registro asociado se puede eliminar.
    puede_eliminar: bool
    deudas_pendientes: int
    saldo_pendiente: float
    # Solo tiene deudas como cliente: al fusionarlo con el usuario real queda eliminado.
    solo_deudas_como_cliente: bool
    registros: list[RegistroAsociado]


class UsuarioFusionRequest(BaseModel):
    # Cliente real que recibe las deudas del duplicado.
    id_destino: int


class UsuarioFusionResponse(BaseModel):
    detail: str
    resultado: str  # 'eliminado' | 'desactivado'
    deudas_reasignadas: int
    id_destino: int


class UsuarioImagenResponse(BaseModel):
    imagen: str | None   # Puede ser None si no hay imagen


class UsuarioOut(UsuarioBase):
    id_usuario: int
    debe_cambiar_contrasena: Optional[bool] = False

    class Config:
        from_attributes = True