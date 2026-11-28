"""
Permisos por rol. Los roles SIEMPRE se leen de la base de datos
(get_current_user), nunca del contenido del token.

    1 = administrador   2 = vendedor   3 = cliente

Uso en un router:

    from app.core.permissions import require_staff, require_admin

    @router.get("/")
    def listar(user: Usuario = Depends(require_staff)):
        ...
"""
from fastapi import Depends, HTTPException, status

from app.core.security import get_current_user
from app.models.usuarios import Usuario

ROL_ADMIN = 1
ROL_VENDEDOR = 2
ROL_CLIENTE = 3

ROLES_STAFF = (ROL_ADMIN, ROL_VENDEDOR)


def require_roles(*roles: int):
    """Devuelve una dependencia que exige que el usuario tenga uno de los roles."""

    def _verificar(user: Usuario = Depends(get_current_user)) -> Usuario:
        if user.rol not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="No tienes permisos para realizar esta acción",
            )
        return user

    return _verificar


# Administrador y vendedor (operación diaria).
require_staff = require_roles(*ROLES_STAFF)

# Solo administrador (cambio de roles, contraseñas ajenas, ajustes manuales
# de inventario y consumo propio).
require_admin = require_roles(ROL_ADMIN)

# Cualquier usuario autenticado y activo.
require_auth = get_current_user
