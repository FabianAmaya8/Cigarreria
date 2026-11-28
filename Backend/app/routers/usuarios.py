from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.permissions import (
    ROL_ADMIN,
    ROL_CLIENTE,
    require_admin,
    require_auth,
    require_staff,
)
from app.core.security import get_password_hash
from app.database import get_db
from app.models.roles import Rol
from app.models.usuarios import Usuario
from app.schemas.usuarios import (
    UsuarioCreate,
    UsuarioImagenResponse,
    UsuarioOut,
    UsuarioResetPassword,
    UsuarioUpdate,
)
from app.utils.registrar_logs import registrar_log

router = APIRouter(
    prefix="/api/usuarios",
    tags=["Usuarios"]
)

# Reglas (decisiones de negocio):
#  - Administrador (1): gestiona a todos, cambia roles y contraseñas ajenas.
#  - Vendedor (2): solo crea / edita / desactiva CLIENTES (rol 3).
#    No cambia roles ni contraseñas y no toca usuarios administrativos.
#  - El cambio obligatorio de contraseña (debe_cambiar_contrasena) se exige
#    únicamente al propio usuario cuando inicia sesión; NUNCA bloquea que
#    un administrador o vendedor gestione a un cliente.


# =========================================================
# FUNCIONES AUXILIARES
# =========================================================

def _obtener_usuario(db: Session, usuario_id: int) -> Usuario:
    usuario = db.query(Usuario).filter(
        Usuario.id_usuario == usuario_id
    ).first()

    if not usuario:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    return usuario


def _validar_gestion(actor: Usuario, objetivo: Usuario) -> None:
    """El administrador gestiona a todos; el vendedor solo a clientes."""
    if actor.rol == ROL_ADMIN:
        return

    if objetivo.rol != ROL_CLIENTE:
        raise HTTPException(
            status_code=403,
            detail="Solo puedes gestionar usuarios con rol cliente"
        )


def _validar_rol_existente(db: Session, rol: int) -> None:
    if not db.query(Rol).filter(Rol.id_rol == rol).first():
        raise HTTPException(status_code=400, detail="El rol indicado no existe")


def _validar_unicos(
    db: Session,
    usuario: Optional[str],
    correo: Optional[str],
    excluir_id: Optional[int] = None,
) -> None:
    if usuario:
        consulta = db.query(Usuario).filter(Usuario.usuario == usuario)
        if excluir_id is not None:
            consulta = consulta.filter(Usuario.id_usuario != excluir_id)
        if consulta.first():
            raise HTTPException(status_code=409, detail="El usuario ya existe")

    if correo:
        consulta = db.query(Usuario).filter(Usuario.correo == correo)
        if excluir_id is not None:
            consulta = consulta.filter(Usuario.id_usuario != excluir_id)
        if consulta.first():
            raise HTTPException(status_code=409, detail="El correo ya está registrado")


def _garantizar_admin_activo(
    db: Session,
    objetivo: Usuario,
    nuevo_rol: int,
    nuevo_activo: bool,
) -> None:
    """Impide dejar el sistema sin ningún administrador activo."""
    era_admin_activo = objetivo.rol == ROL_ADMIN and bool(objetivo.activo)
    seguira_siendo = nuevo_rol == ROL_ADMIN and bool(nuevo_activo)

    if not era_admin_activo or seguira_siendo:
        return

    # Bloquea las filas de administradores activos para evitar que dos
    # solicitudes simultáneas desactiven a los dos últimos administradores.
    otros = (
        db.query(Usuario.id_usuario)
        .filter(
            Usuario.rol == ROL_ADMIN,
            Usuario.activo.is_(True),
            Usuario.id_usuario != objetivo.id_usuario,
        )
        .with_for_update()
        .all()
    )

    if not otros:
        raise HTTPException(
            status_code=409,
            detail="Debe existir al menos un administrador activo"
        )


# =========================================================
# CREAR USUARIO
# =========================================================

@router.post("/", response_model=UsuarioOut)
def create_usuario(
    datos: UsuarioCreate,
    db: Session = Depends(get_db),
    actor: Usuario = Depends(require_staff),
):
    es_admin = actor.rol == ROL_ADMIN

    if es_admin:
        rol = datos.rol if datos.rol is not None else ROL_CLIENTE
        _validar_rol_existente(db, rol)
    else:
        # El vendedor no puede elegir rol ni contraseña.
        if datos.rol not in (None, ROL_CLIENTE):
            raise HTTPException(
                status_code=403,
                detail="El vendedor solo puede crear usuarios con rol cliente"
            )
        if datos.contrasena is not None:
            raise HTTPException(
                status_code=403,
                detail="El vendedor no puede definir contraseñas"
            )
        rol = ROL_CLIENTE

    _validar_unicos(db, datos.usuario, datos.correo)

    if datos.contrasena is None:
        # Contraseña inicial = nombre de usuario (hasheada); el cambio es
        # obligatorio cuando ese usuario inicie sesión.
        contrasena_inicial = datos.usuario
        forzar_cambio = True
    else:
        contrasena_inicial = datos.contrasena
        forzar_cambio = bool(datos.forzar_cambio)

    nuevo = Usuario(
        nombre=datos.nombre.strip(),
        usuario=datos.usuario,
        contrasena=get_password_hash(contrasena_inicial),
        correo=str(datos.correo) if datos.correo else None,
        rol=rol,
        activo=datos.activo,
        debe_cambiar_contrasena=forzar_cambio,
    )

    try:
        db.add(nuevo)
        db.flush()

        registrar_log(
            db,
            actor.id_usuario,
            "Crear usuario",
            f"Usuario creado: {nuevo.usuario} (ID {nuevo.id_usuario}, rol {rol})",
            tabla="usuarios",
            commit=False,
        )

        db.commit()
        db.refresh(nuevo)
        return nuevo

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="El usuario o el correo ya están registrados"
        )
    except Exception:
        db.rollback()
        raise


# =========================================================
# LISTAR USUARIOS
# =========================================================

@router.get("/", response_model=List[UsuarioOut])
def get_usuarios(
    buscar: Optional[str] = Query(None, max_length=100),
    rol: Optional[int] = Query(None),
    activo: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    actor: Usuario = Depends(require_staff),
):
    consulta = db.query(Usuario)

    if actor.rol == ROL_ADMIN:
        if rol is not None:
            consulta = consulta.filter(Usuario.rol == rol)
    else:
        # El vendedor solo ve clientes.
        consulta = consulta.filter(Usuario.rol == ROL_CLIENTE)

    if activo is not None:
        consulta = consulta.filter(Usuario.activo.is_(activo))

    if buscar and buscar.strip():
        termino = buscar.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        patron = f"%{termino}%"
        consulta = consulta.filter(
            or_(
                Usuario.nombre.ilike(patron, escape="\\"),
                Usuario.usuario.ilike(patron, escape="\\"),
                Usuario.correo.ilike(patron, escape="\\"),
            )
        )

    return consulta.order_by(Usuario.nombre.asc()).all()


# =========================================================
# IMAGEN DE UN USUARIO
# (definida antes de /{usuario_id} por claridad; las rutas no chocan)
# =========================================================

@router.get("/imagen/{id_usuario}", response_model=UsuarioImagenResponse)
def get_usuario_imagen(
    id_usuario: int,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_auth),
):
    usuario = _obtener_usuario(db, id_usuario)
    return usuario


# =========================================================
# OBTENER UN USUARIO
# =========================================================

@router.get("/{usuario_id}", response_model=UsuarioOut)
def get_usuario(
    usuario_id: int,
    db: Session = Depends(get_db),
    actor: Usuario = Depends(require_staff),
):
    usuario = _obtener_usuario(db, usuario_id)

    if usuario.id_usuario != actor.id_usuario:
        _validar_gestion(actor, usuario)

    return usuario


# =========================================================
# ACTUALIZAR USUARIO
# =========================================================

@router.put("/{usuario_id}", response_model=UsuarioOut)
def update_usuario(
    usuario_id: int,
    datos: UsuarioUpdate,
    db: Session = Depends(get_db),
    actor: Usuario = Depends(require_staff),
):
    usuario = _obtener_usuario(db, usuario_id)
    _validar_gestion(actor, usuario)

    cambios = datos.model_dump(exclude_unset=True)

    # Estos campos no admiten NULL en la base de datos. El correo es
    # opcional: enviarlo en null lo elimina.
    for campo in ("nombre", "usuario", "activo"):
        if campo in cambios and cambios[campo] is None:
            raise HTTPException(
                status_code=400,
                detail=f"El campo '{campo}' no puede ser nulo"
            )

    nuevo_rol = usuario.rol

    if "rol" in cambios:
        if cambios["rol"] is None:
            raise HTTPException(status_code=400, detail="El rol no puede ser nulo")

        if actor.rol != ROL_ADMIN and cambios["rol"] != usuario.rol:
            raise HTTPException(
                status_code=403,
                detail="Solo el administrador puede cambiar roles"
            )

        if cambios["rol"] != usuario.rol:
            _validar_rol_existente(db, cambios["rol"])
            nuevo_rol = cambios["rol"]

    nuevo_activo = cambios.get("activo", usuario.activo)

    _garantizar_admin_activo(db, usuario, nuevo_rol, nuevo_activo)

    if "usuario" in cambios and cambios["usuario"] != usuario.usuario:
        _validar_unicos(db, cambios["usuario"], None, usuario.id_usuario)

    if "correo" in cambios:
        cambios["correo"] = str(cambios["correo"]) if cambios["correo"] else None

        if cambios["correo"] and cambios["correo"] != usuario.correo:
            _validar_unicos(db, None, cambios["correo"], usuario.id_usuario)

    try:
        for campo, valor in cambios.items():
            if campo == "nombre":
                valor = valor.strip()
            setattr(usuario, campo, valor)

        if cambios:
            registrar_log(
                db,
                actor.id_usuario,
                "Actualizar usuario",
                f"Usuario {usuario.id_usuario} ({usuario.usuario}) actualizado. "
                f"Campos: {', '.join(sorted(cambios.keys()))}",
                tabla="usuarios",
                commit=False,
            )

        db.commit()
        db.refresh(usuario)
        return usuario

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="El usuario o el correo ya están registrados"
        )
    except Exception:
        db.rollback()
        raise


# =========================================================
# RESTABLECER CONTRASEÑA (solo administrador)
# =========================================================

@router.put("/{usuario_id}/password")
def restablecer_password(
    usuario_id: int,
    datos: UsuarioResetPassword,
    db: Session = Depends(get_db),
    actor: Usuario = Depends(require_admin),
):
    usuario = _obtener_usuario(db, usuario_id)

    if datos.nueva_contrasena is None:
        # Sin contraseña indicada: vuelve a la inicial (= usuario) y el
        # cambio es obligatorio sí o sí.
        nueva = usuario.usuario
        forzar_cambio = True
    else:
        nueva = datos.nueva_contrasena
        forzar_cambio = datos.forzar_cambio

    try:
        usuario.contrasena = get_password_hash(nueva)
        usuario.debe_cambiar_contrasena = forzar_cambio

        registrar_log(
            db,
            actor.id_usuario,
            "Restablecer contraseña",
            f"Contraseña restablecida al usuario {usuario.id_usuario} "
            f"({usuario.usuario}). Cambio obligatorio: {forzar_cambio}",
            tabla="usuarios",
            commit=False,
        )

        db.commit()

        return {
            "mensaje": "Contraseña restablecida correctamente",
            "debe_cambiar_contrasena": forzar_cambio,
        }

    except Exception:
        db.rollback()
        raise


# =========================================================
# ELIMINAR USUARIO (solo administrador)
# =========================================================
# Un usuario con ventas, deudas, logs, etc. no puede borrarse (claves
# foráneas). En ese caso se responde 409 y debe desactivarse (PUT activo=false).

@router.delete("/{usuario_id}")
def delete_usuario(
    usuario_id: int,
    db: Session = Depends(get_db),
    actor: Usuario = Depends(require_admin),
):
    usuario = _obtener_usuario(db, usuario_id)

    if usuario.id_usuario == actor.id_usuario:
        raise HTTPException(
            status_code=400,
            detail="No puedes eliminar tu propio usuario"
        )

    _garantizar_admin_activo(db, usuario, usuario.rol, False)

    nombre_usuario = usuario.usuario

    try:
        db.delete(usuario)
        db.flush()

        registrar_log(
            db,
            actor.id_usuario,
            "Eliminar usuario",
            f"Usuario eliminado: {nombre_usuario} (ID {usuario_id})",
            tabla="usuarios",
            commit=False,
        )

        db.commit()
        return {"detail": "Usuario eliminado correctamente"}

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail=(
                "El usuario tiene registros asociados (ventas, deudas, logs…). "
                "Desactívalo en lugar de eliminarlo."
            )
        )
    except Exception:
        db.rollback()
        raise