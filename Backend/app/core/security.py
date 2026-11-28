import os
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.usuarios import Usuario

load_dotenv()


# ---------------------------------------------------------------
# Configuración (falla al arrancar con un mensaje claro si falta)
# ---------------------------------------------------------------
def _variable_obligatoria(nombre: str) -> str:
    valor = os.getenv(nombre)
    if not valor:
        raise RuntimeError(
            f"Falta la variable de entorno obligatoria '{nombre}'"
        )
    return valor


SECRET_KEY = _variable_obligatoria("Secret_Key")

try:
    ACCESS_TOKEN_EXPIRE_MINUTES = int(_variable_obligatoria("Tiempo_Token"))
except ValueError:
    raise RuntimeError("La variable 'Tiempo_Token' debe ser un entero (minutos)")

ALGORITHM = "HS256"

# Código que el frontend puede leer en la cabecera X-Error-Code.
CODIGO_CAMBIO_CONTRASENA = "PASSWORD_CHANGE_REQUIRED"

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")


# ---------------------------------------------------------------
# Contraseñas
# ---------------------------------------------------------------
def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


# ---------------------------------------------------------------
# Tokens
# ---------------------------------------------------------------
def create_access_token(data: dict, expires_delta: timedelta | None = None):
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(minutes=15))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def _no_autenticado(detalle: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detalle,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _usuario_desde_token(token: str, db: Session) -> Usuario:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        raise _no_autenticado("Token inválido o expirado")

    user_id = payload.get("id")
    if user_id is None:
        raise _no_autenticado("Token inválido")

    user = db.query(Usuario).filter(Usuario.id_usuario == user_id).first()

    # Mensaje genérico: no revela si el usuario existe o fue desactivado.
    if not user or not user.activo:
        raise _no_autenticado("Sesión no válida")

    return user


def get_current_user_allow_pending(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> Usuario:
    """
    Usuario autenticado y activo, aunque tenga pendiente el cambio
    obligatorio de contraseña. SOLO para el endpoint de cambio de contraseña.
    """
    return _usuario_desde_token(token, db)


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> Usuario:
    """
    Usuario autenticado, activo y sin cambio de contraseña pendiente.
    Es la dependencia base de todos los endpoints protegidos.
    """
    user = _usuario_desde_token(token, db)

    # getattr: la columna se agrega con el script 05 (fase de usuarios).
    if getattr(user, "debe_cambiar_contrasena", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Debes cambiar tu contraseña antes de continuar",
            headers={"X-Error-Code": CODIGO_CAMBIO_CONTRASENA},
        )

    return user
