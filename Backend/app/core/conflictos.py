"""
Conflictos de edición para las operaciones hechas sin conexión (PLAN_OFFLINE.md, B1).

Una edición que se hizo sin conexión envía, junto a los cambios, los valores que el
dispositivo tenía de esos campos (`valores_anteriores`). Si alguno ya no coincide con
el valor actual (otro dispositivo lo cambió mientras tanto), no se aplica nada y se
responde 409 con los valores actuales, para que el usuario decida.

Sin `valores_anteriores` (la app en línea) todo funciona como antes.
"""
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Iterable, Optional

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder

CODIGO_CONFLICTO = "CONFLICTO_EDICION"


def _a_fecha(valor: Any) -> Optional[datetime]:
    if isinstance(valor, datetime):
        fecha = valor
    elif isinstance(valor, str):
        try:
            fecha = datetime.fromisoformat(valor.strip().replace("Z", "+00:00"))
        except ValueError:
            return None
    else:
        return None
    if fecha.tzinfo is not None:
        fecha = fecha.astimezone(timezone.utc).replace(tzinfo=None)
    return fecha


def _vacio(valor: Any) -> bool:
    return valor is None or (isinstance(valor, str) and valor.strip() == "")


def valores_iguales(actual: Any, anterior: Any) -> bool:
    """Compara el valor guardado con el que envió el dispositivo, sin depender del formato."""
    if _vacio(actual) or _vacio(anterior):
        return _vacio(actual) and _vacio(anterior)
    if isinstance(actual, bool) or isinstance(anterior, bool):
        return bool(actual) == bool(anterior)
    if isinstance(actual, datetime):
        return _a_fecha(anterior) == _a_fecha(actual)
    if isinstance(actual, (int, float, Decimal)) and not isinstance(actual, bool):
        try:
            return Decimal(str(actual)) == Decimal(str(anterior))
        except (InvalidOperation, ValueError):
            return False
    return str(actual) == str(anterior)


def verificar_valores_anteriores(
    objeto: Any,
    anteriores: Optional[dict],
    campos_permitidos: Iterable[str],
    entidad: str,
) -> None:
    """
    Lanza 400 si se envía un campo que no se puede comparar y 409 si algún valor
    anterior no coincide con el actual. No hace nada si `anteriores` es None.
    """
    if anteriores is None:
        return
    permitidos = set(campos_permitidos)
    desconocidos = sorted(set(anteriores) - permitidos)
    if desconocidos:
        raise HTTPException(
            status_code=400,
            detail=f"Campos no válidos en valores_anteriores: {', '.join(desconocidos)}",
        )

    en_conflicto = [
        campo
        for campo, anterior in anteriores.items()
        if not valores_iguales(getattr(objeto, campo), anterior)
    ]
    if not en_conflicto:
        return

    raise HTTPException(
        status_code=409,
        detail={
            "mensaje": (
                f"{entidad} cambió en otro dispositivo mientras se editaba sin conexión. "
                "Revisa los valores actuales antes de guardar."
            ),
            "campos": en_conflicto,
            "actuales": jsonable_encoder(
                {campo: getattr(objeto, campo) for campo in sorted(permitidos)}
            ),
        },
        headers={"X-Error-Code": CODIGO_CONFLICTO},
    )
