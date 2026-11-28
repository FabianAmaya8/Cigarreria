"""
Límite de intentos de login usando el Redis que ya usa el POS.
Si Redis no responde, NO se bloquea el login (falla abierta).
"""
import os

from fastapi import HTTPException, Request, status

from app.core.redis import redis_pos

MAX_INTENTOS = int(os.getenv("LOGIN_MAX_INTENTOS", "5"))
VENTANA_SEGUNDOS = int(os.getenv("LOGIN_VENTANA_SEGUNDOS", "900"))


def _clave(request: Request, username: str) -> str:
    ip = request.client.host if request.client else "desconocida"
    return f"auth:login:fallos:{ip}:{username.strip().lower()}"


def verificar_bloqueo_login(request: Request, username: str) -> None:
    clave = _clave(request, username)

    try:
        intentos = redis_pos.get(clave)
        if intentos is not None and int(intentos) >= MAX_INTENTOS:
            espera = max(int(redis_pos.ttl(clave)), 1)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Demasiados intentos fallidos. Intenta de nuevo más tarde.",
                headers={"Retry-After": str(espera)},
            )
    except HTTPException:
        raise
    except Exception:
        return


def registrar_fallo_login(request: Request, username: str) -> None:
    clave = _clave(request, username)

    try:
        intentos = redis_pos.incr(clave)
        if intentos == 1:
            redis_pos.expire(clave, VENTANA_SEGUNDOS)
    except Exception:
        pass


def limpiar_fallos_login(request: Request, username: str) -> None:
    try:
        redis_pos.delete(_clave(request, username))
    except Exception:
        pass
