"""
Bolsillos y disponible para bolsillos (REGLAS.md §12).

Extremos en libro_mayor:
    envío nocturno:      caja Principal      -> disponible_bolsillos
    asignar a bolsillo:  disponible_bolsillos -> bolsillo
    retirar de bolsillo: bolsillo             -> disponible_bolsillos
    pago desde bolsillo: bolsillo             -> externo

    Disponible = entradas - salidas de 'disponible_bolsillos'.
    Saldo de un bolsillo = entradas - salidas de ese bolsillo.

MySQL es la fuente de verdad. Redis guarda una copia acumulada del
disponible (clave cierre:bolsillos:total):
    - Se actualiza solo DESPUÉS del commit, con INCRBYFLOAT.
    - Cada movimiento se aplica una sola vez (marca por id de movimiento).
    - Se puede reconstruir desde MySQL en cualquier momento.
    - Las validaciones de saldo usan siempre MySQL, nunca Redis.

Candado: las operaciones sobre el disponible bloquean la fila de la caja
Principal (la misma que toma el cierre), para serializarse con él.
"""
import logging
from dataclasses import dataclass, field
from decimal import Decimal
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.core.redis import redis_pos
from app.core.tiempo import ahora_utc
from app.models.bolsillo import Bolsillo
from app.models.bolsilloMovimiento import BolsilloMovimiento
from app.models.libro_mayor import LibroMayor
from app.services import dinero_service as dinero
from app.services.dinero_service import CAJA_PRINCIPAL, a_decimal

logger = logging.getLogger("cigarreria")

DISPONIBLE = "disponible_bolsillos"
REDIS_KEY_TOTAL = "cierre:bolsillos:total"
REDIS_PREFIJO_APLICADO = "cierre:bolsillos:aplicado:"
TTL_MARCA_APLICADO = 7 * 24 * 3600

# Aplica un incremento una sola vez por movimiento.
_SCRIPT_INCREMENTO_UNICO = """
if redis.call('SET', KEYS[2], '1', 'NX', 'EX', ARGV[2]) then
    redis.call('INCRBYFLOAT', KEYS[1], ARGV[1])
    return 1
end
return 0
"""


@dataclass
class CambioDisponible:
    """Variación del disponible que se aplicará a Redis tras el commit."""
    id_movimiento: int
    variacion: Decimal


@dataclass
class ResultadoBolsillo:
    movimiento: BolsilloMovimiento
    asiento: LibroMayor
    cambios_redis: List[CambioDisponible] = field(default_factory=list)


# ============================================================
# SALDOS DESDE MYSQL
# ============================================================

def _saldo_extremo(db: Session, tipo: str, id_extremo: Optional[int] = None) -> Decimal:
    condicion_destino = LibroMayor.destino_tipo == tipo
    condicion_origen = LibroMayor.origen_tipo == tipo

    if id_extremo is not None:
        condicion_destino = condicion_destino & (LibroMayor.destino_id == id_extremo)
        condicion_origen = condicion_origen & (LibroMayor.origen_id == id_extremo)

    entradas = case((condicion_destino, LibroMayor.monto), else_=0)
    salidas = case((condicion_origen, LibroMayor.monto), else_=0)

    total = (
        db.query(func.coalesce(func.sum(entradas - salidas), 0))
        .filter(LibroMayor.estado == "activo")
        .scalar()
    )
    return a_decimal(total)


def disponible_db(db: Session) -> Decimal:
    """Disponible para bolsillos según MySQL (fuente de verdad)."""
    return _saldo_extremo(db, DISPONIBLE)


def saldo_bolsillo_segun_libro(db: Session, id_bolsillo: int) -> Decimal:
    return _saldo_extremo(db, "bolsillo", id_bolsillo)


def bloquear_disponible(db: Session) -> None:
    dinero.bloquear_cajas(db, [CAJA_PRINCIPAL])


def obtener_bolsillo_activo(db: Session, id_bolsillo: int, bloquear: bool = True) -> Bolsillo:
    consulta = db.query(Bolsillo).filter(
        Bolsillo.id_bolsillo == id_bolsillo,
        Bolsillo.activo.is_(True),
    )

    if bloquear:
        consulta = consulta.with_for_update()

    bolsillo = consulta.first()

    if not bolsillo:
        raise HTTPException(status_code=404, detail="Bolsillo no encontrado")

    return bolsillo


# ============================================================
# MOVIMIENTOS DE BOLSILLO
# ============================================================

def mover_bolsillo(
    db: Session,
    *,
    tipo: str,
    id_bolsillo: int,
    monto,
    id_usuario: int,
    motivo: Optional[str] = None,
    destino_pago: tuple = ("externo", None),
    tipo_libro: str = "movimiento_bolsillo",
    extra_libro: Optional[dict] = None,
) -> ResultadoBolsillo:
    """
    tipo = 'entrada': del disponible al bolsillo (exige disponible).
    tipo = 'salida':  del bolsillo al disponible (exige saldo del bolsillo).
    tipo = 'pago':    del bolsillo hacia afuera (exige saldo del bolsillo).

    Para pagos de compra: destino_pago=('proveedor', id), tipo_libro=
    'pago_compra' y extra_libro con id_compra, id_pago_compra y la
    referencia de la operación.
    """
    monto = a_decimal(monto)

    if monto <= 0:
        raise HTTPException(status_code=400, detail="El monto debe ser mayor que cero")

    if tipo not in ("entrada", "salida", "pago"):
        raise HTTPException(status_code=400, detail="Tipo de movimiento inválido")

    bloquear_disponible(db)
    bolsillo = obtener_bolsillo_activo(db, id_bolsillo)

    if tipo == "entrada":
        disponible = disponible_db(db)

        if monto > disponible:
            raise HTTPException(
                status_code=400,
                detail=f"El total disponible es insuficiente: disponible ${disponible}, requerido ${monto}",
            )

        origen = (DISPONIBLE, None)
        destino = ("bolsillo", bolsillo.id_bolsillo)
        bolsillo.saldo_actual = a_decimal(bolsillo.saldo_actual) + monto
        variacion = -monto

    else:
        saldo = a_decimal(bolsillo.saldo_actual)

        if monto > saldo:
            raise HTTPException(status_code=400, detail="Saldo insuficiente en el bolsillo")

        origen = ("bolsillo", bolsillo.id_bolsillo)
        destino = (DISPONIBLE, None) if tipo == "salida" else destino_pago
        bolsillo.saldo_actual = saldo - monto
        variacion = monto if tipo == "salida" else Decimal("0.00")

    datos_libro = dict(
        referencia_tipo="bolsillo",
        referencia_id=bolsillo.id_bolsillo,
        concepto=f"Bolsillo {bolsillo.nombre}: {tipo}",
        observaciones=motivo,
    )
    datos_libro.update(extra_libro or {})

    asiento = dinero.registrar_movimiento(
        db,
        tipo=tipo_libro,
        origen_tipo=origen[0],
        origen_id=origen[1],
        destino_tipo=destino[0],
        destino_id=destino[1],
        monto=monto,
        id_usuario=id_usuario,
        **datos_libro,
    )

    movimiento = BolsilloMovimiento(
        id_bolsillo=bolsillo.id_bolsillo,
        id_caja=CAJA_PRINCIPAL,
        id_usuario=id_usuario,
        tipo=tipo,
        monto=monto,
        motivo=motivo,
        fecha=ahora_utc(),
    )
    db.add(movimiento)
    db.flush()

    cambios = []
    if variacion != 0:
        cambios.append(CambioDisponible(id_movimiento=asiento.id_movimiento, variacion=variacion))

    return ResultadoBolsillo(movimiento=movimiento, asiento=asiento, cambios_redis=cambios)


# ============================================================
# REDIS (SIEMPRE DESPUÉS DEL COMMIT)
# ============================================================

def aplicar_cambios_redis(cambios: List[CambioDisponible]) -> None:
    """
    Aplica las variaciones del disponible en Redis, una sola vez por
    movimiento. Si Redis falla, MySQL ya tiene el dato correcto y la
    caché se corrige con reconstruir_redis().
    """
    for cambio in cambios:
        try:
            redis_pos.eval(
                _SCRIPT_INCREMENTO_UNICO,
                2,
                REDIS_KEY_TOTAL,
                f"{REDIS_PREFIJO_APLICADO}{cambio.id_movimiento}",
                str(a_decimal(cambio.variacion)),
                TTL_MARCA_APLICADO,
            )
        except Exception as error:
            logger.error(
                "No se pudo actualizar Redis para el movimiento %s: %s. "
                "Ejecute la reconstrucción del disponible.",
                cambio.id_movimiento,
                error,
            )


def reconstruir_redis(db: Session) -> Decimal:
    """Sobrescribe la caché de Redis con el disponible calculado en MySQL."""
    disponible = disponible_db(db)
    redis_pos.set(REDIS_KEY_TOTAL, str(disponible))
    return disponible


def disponible_redis() -> Optional[Decimal]:
    valor = redis_pos.get(REDIS_KEY_TOTAL)
    return a_decimal(valor) if valor is not None else None


def obtener_disponible(db: Session) -> Decimal:
    """
    Disponible para mostrar: usa Redis y, si no tiene valor, lo
    reconstruye desde MySQL.
    """
    try:
        valor = disponible_redis()
        if valor is not None:
            return valor
        return reconstruir_redis(db)
    except Exception as error:
        logger.error("Redis no disponible, se usa MySQL: %s", error)
        return disponible_db(db)
