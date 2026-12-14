import logging
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy.orm import Session

from app.core.rate_limit import (
    limpiar_fallos_login,
    registrar_fallo_login,
    verificar_bloqueo_login,
)
from app.core.security import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    create_access_token,
    get_password_hash,
    verify_password,
)
from app.core.dispositivos import leer_cabeceras, registrar_dispositivo
from app.database import get_db
from app.models.usuarios import Usuario
from app.schemas.auth import Token, UserResponse
from app.utils.file_storage import guardar_imagen

logger = logging.getLogger("cigarreria.auth")

router = APIRouter()

_VALIDADOR_CORREO = TypeAdapter(EmailStr)


def _normalizar_correo(correo: Optional[str]) -> Optional[str]:
    """Correo vacío -> None; si se envía, debe tener un formato válido."""
    if correo is None or not correo.strip():
        return None

    try:
        return str(_VALIDADOR_CORREO.validate_python(correo.strip()))
    except ValidationError:
        raise HTTPException(status_code=400, detail="El correo no tiene un formato válido")


# --- Registro público (siempre rol 3 = cliente) ---
@router.post("/register", response_model=UserResponse)
async def register(
    nombre: str = Form(...),
    usuario: str = Form(...),
    contrasena: str = Form(...),
    # El correo es opcional (REGLAS.md §4).
    correo: Optional[str] = Form(None),
    imagen: UploadFile = File(None),
    db: Session = Depends(get_db),
):
    correo = _normalizar_correo(correo)

    if db.query(Usuario).filter(Usuario.usuario == usuario).first():
        raise HTTPException(status_code=400, detail="El usuario ya existe")
    if correo and db.query(Usuario).filter(Usuario.correo == correo).first():
        raise HTTPException(status_code=400, detail="El correo ya está registrado")

    image_path = None

    if imagen:
        try:
            image_path = await guardar_imagen(imagen, "usuarios/avatares")
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))

    new_user = Usuario(
        nombre=nombre,
        usuario=usuario,
        contrasena=get_password_hash(contrasena),
        rol=3,  # forzado: el registro público nunca asigna otro rol
        correo=correo,
        imagen=image_path,
        activo=True,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user


# --- Login ---
@router.post("/login")
def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    username = form_data.username

    # 429 si ya hubo demasiados fallos desde esta IP para este usuario.
    verificar_bloqueo_login(request, username)

    user = db.query(Usuario).filter(
        (Usuario.usuario == username) | (Usuario.correo == username)
    ).first()

    if not user or not verify_password(form_data.password, user.contrasena):
        registrar_fallo_login(request, username)
        raise HTTPException(status_code=400, detail="Credenciales inválidas")

    if not user.activo:
        registrar_fallo_login(request, username)
        raise HTTPException(status_code=403, detail="Usuario inactivo")

    limpiar_fallos_login(request, username)

    # Registra o actualiza el dispositivo desde el que se inicia sesión (PLAN_OFFLINE.md,
    # sección 2.5). Es informativo: si falla, el inicio de sesión sigue igual.
    try:
        if registrar_dispositivo(db, leer_cabeceras(request), user.id_usuario) is not None:
            db.commit()
    except Exception as error:  # noqa: BLE001
        db.rollback()
        logger.warning("No se pudo registrar el dispositivo al iniciar sesión: %s", error)

    role_redirects = {
        1: "/admin",
        2: "/estadisticas",
        3: "/",
    }
    destino = role_redirects.get(user.rol, "/")

    access_token = create_access_token(
        data={"id": user.id_usuario, "rol": user.rol},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "redirect": destino,
        # False hasta que exista la columna (script 05, fase de usuarios).
        "debe_cambiar_contrasena": bool(
            getattr(user, "debe_cambiar_contrasena", False)
        ),
        # El frontend puede sugerir periódicamente agregar un correo; la
        # sugerencia se puede omitir y nunca bloquea el acceso.
        "sugerir_correo": not user.correo,
    }
