from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.security import (
    get_current_user,
    get_current_user_allow_pending,
    get_password_hash,
    verify_password,
)
from app.database import get_db
from app.models.usuarios import Usuario
from app.schemas.usuario_personal import (
    CambiarPassword,
    ImagenResponse,
    UsuarioPerfilResponse,
    UsuarioPerfilUpdate,
)
from app.utils.file_storage import (
    eliminar_archivo,
    guardar_imagen,
)
from app.utils.registrar_logs import registrar_log


router = APIRouter(
    prefix="/api/perfil",
    tags=["Perfil"]
)

# ---------------------------------------------------------
# 1️⃣ Obtener información personal
# Permitido aunque el cambio de contraseña esté pendiente, para que el
# frontend pueda leer debe_cambiar_contrasena.
# ---------------------------------------------------------
@router.get("/", response_model=UsuarioPerfilResponse)
def obtener_perfil(
    current_user: Usuario = Depends(get_current_user_allow_pending)
):
    return current_user


# ---------------------------------------------------------
# 2️⃣ Actualizar datos personales
# ---------------------------------------------------------
@router.put("/datos", response_model=UsuarioPerfilResponse)
def actualizar_datos(
    datos: UsuarioPerfilUpdate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    # Los campos en None se ignoran, salvo el correo: None (o "") lo quita.
    cambios = {
        clave: valor
        for clave, valor in datos.model_dump(exclude_unset=True).items()
        if valor is not None or clave == "correo"
    }

    # Validar si el nuevo nombre de usuario ya existe
    if "usuario" in cambios and cambios["usuario"] != current_user.usuario:
        usuario_existente = (
            db.query(Usuario)
            .filter(Usuario.usuario == cambios["usuario"])
            .first()
        )

        if usuario_existente:
            raise HTTPException(
                status_code=409,
                detail="El nombre de usuario ya está en uso."
            )

    # Validar si el nuevo correo ya existe
    if cambios.get("correo") and str(cambios["correo"]) != current_user.correo:
        correo_existente = (
            db.query(Usuario)
            .filter(Usuario.correo == str(cambios["correo"]))
            .first()
        )

        if correo_existente:
            raise HTTPException(
                status_code=409,
                detail="El correo ya está registrado."
            )

    # Actualizar únicamente los campos enviados
    for key, value in cambios.items():
        setattr(current_user, key, (str(value) if value else None) if key == "correo" else value)

    db.commit()
    db.refresh(current_user)

    return current_user


# ---------------------------------------------------------
# 3️⃣ Cambiar contraseña
# Es el ÚNICO endpoint (junto con GET /) que funciona mientras el cambio
# obligatorio de contraseña está pendiente.
# ---------------------------------------------------------
@router.put("/password")
def cambiar_password(
    datos: CambiarPassword,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user_allow_pending)
):
    if not verify_password(datos.actual, current_user.contrasena):
        raise HTTPException(status_code=400, detail="La contraseña actual es incorrecta")

    if datos.nueva == datos.actual:
        raise HTTPException(
            status_code=400,
            detail="La nueva contraseña debe ser diferente de la actual"
        )

    if datos.nueva.strip().lower() == (current_user.usuario or "").lower():
        raise HTTPException(
            status_code=400,
            detail="La nueva contraseña no puede ser igual a tu nombre de usuario"
        )

    current_user.contrasena = get_password_hash(datos.nueva)
    current_user.debe_cambiar_contrasena = False

    registrar_log(
        db,
        current_user.id_usuario,
        "Cambio de contraseña",
        f"El usuario {current_user.usuario} cambió su contraseña",
        tabla="usuarios",
        commit=False,
    )

    db.commit()
    return {"mensaje": "Contraseña actualizada correctamente"}


# ---------------------------------------------------------
# 4️⃣ Subir / cambiar imagen de perfil
# ---------------------------------------------------------
@router.put("/imagen", response_model=ImagenResponse)
async def subir_imagen(
    imagen: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    try:
        nueva_imagen = await guardar_imagen(
            imagen,
            "usuarios/avatares"
        )
    except ValueError as e:
        raise HTTPException(
            status_code=400,
            detail=str(e)
        )

    imagen_anterior = current_user.imagen

    current_user.imagen = nueva_imagen

    db.commit()
    db.refresh(current_user)

    if imagen_anterior:
        eliminar_archivo(imagen_anterior)

    return {
        "mensaje": "Imagen actualizada correctamente",
        "imagen": nueva_imagen
    }