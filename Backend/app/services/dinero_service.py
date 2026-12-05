"""
Servicio central de dinero.

Es el ÚNICO punto del backend que modifica cajas.saldo_actual. Cada
cambio de saldo se registra en libro_mayor en la misma transacción
(REGLAS.md §6 y §13).

Reglas aplicadas:
    - Cada movimiento mueve un monto > 0 desde un origen hacia un destino.
    - Saldo de caja = entradas activas - salidas activas del libro mayor.
    - Principal (permite_negativo) solo puede quedar negativa por una
      transferencia_deuda. Recargas y Chance nunca quedan negativas.
    - clave_operacion evita registrar dos veces la misma operación.
    - Las correcciones se hacen con un movimiento inverso (reversion);
      nunca se borra el historial.

Transacciones: este servicio solo hace flush(). El router que lo usa
hace un único commit() o rollback().

Bloqueos: las cajas se bloquean con SELECT ... FOR UPDATE en orden
ascendente de id. Una operación que mueve varias cajas debe llamar
primero a bloquear_cajas() con TODAS las cajas que va a tocar, para que
el orden de bloqueo sea siempre el mismo y no haya bloqueos cruzados.
"""
from decimal import Decimal, InvalidOperation
from typing import Iterable, Optional

from fastapi import HTTPException
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.core.tiempo import ahora_utc
from app.models.cajas import Caja
from app.models.libro_mayor import LibroMayor


# ============================================================
# CAJAS Y CONCEPTOS
# ============================================================

CAJA_PRINCIPAL = 1
CAJA_CHANCE = 2
CAJA_RECARGAS = 3

# La caja la determina el concepto, nunca el método de pago.
CAJA_POR_CONCEPTO = {
    "productos": CAJA_PRINCIPAL,
    "adicional": CAJA_PRINCIPAL,
    "recarga": CAJA_RECARGAS,
    "chance": CAJA_CHANCE,
}

# Única operación que puede dejar en negativo una caja con
# permite_negativo (Principal).
TIPOS_QUE_PERMITEN_NEGATIVO = {"transferencia_deuda"}

TIPOS_MOVIMIENTO = {
    "venta",
    "abono_deuda",
    "transferencia_deuda",
    "pago_tercero",
    "envio_bolsillos",
    "movimiento_bolsillo",
    "pago_compra",
    "devolucion_compra",
    "compensacion",
    "transferencia",
    "ajuste",
    "reversion",
    "gasto",
    "otro",
}

CENTAVOS = Decimal("0.01")


def a_decimal(valor) -> Decimal:
    """Convierte a Decimal con dos decimales."""
    try:
        return Decimal(str(valor if valor is not None else 0)).quantize(CENTAVOS)
    except (InvalidOperation, TypeError, ValueError):
        raise HTTPException(status_code=400, detail=f"Valor monetario inválido: {valor}")


# ============================================================
# BLOQUEOS
# ============================================================

def bloquear_cajas(db: Session, ids_caja: Iterable[int]) -> dict:
    """
    Bloquea las cajas indicadas en orden ascendente de id y las devuelve
    como {id_caja: Caja}. Falla si alguna no existe o está inactiva.
    """
    ids = sorted(set(ids_caja))
    cajas = {}

    for id_caja in ids:
        caja = (
            db.query(Caja)
            .filter(Caja.id_caja == id_caja)
            .with_for_update()
            .first()
        )

        if not caja:
            raise HTTPException(status_code=400, detail=f"No existe la caja {id_caja}")

        if caja.activo is False:
            raise HTTPException(status_code=400, detail=f"La caja {caja.nombre} está inactiva")

        cajas[id_caja] = caja

    return cajas


# ============================================================
# REGISTRO DE MOVIMIENTOS
# ============================================================

def _validar_clave_libre(db: Session, clave_operacion: Optional[str]) -> None:
    if not clave_operacion:
        return

    existe = (
        db.query(LibroMayor.id_movimiento)
        .filter(LibroMayor.clave_operacion == clave_operacion)
        .first()
    )

    if existe:
        raise HTTPException(
            status_code=409,
            detail="La operación ya fue registrada anteriormente",
        )


def registrar_movimiento(
    db: Session,
    *,
    tipo: str,
    origen_tipo: str,
    destino_tipo: str,
    monto,
    id_usuario: int,
    origen_id: Optional[int] = None,
    destino_id: Optional[int] = None,
    naturaleza: str = "fisica",
    clave_operacion: Optional[str] = None,
    referencia_tipo: Optional[str] = None,
    referencia_id: Optional[int] = None,
    concepto: Optional[str] = None,
    observaciones: Optional[str] = None,
    id_compra: Optional[int] = None,
    id_pago_compra: Optional[int] = None,
    id_movimiento_revertido: Optional[int] = None,
) -> LibroMayor:
    """
    Registra un movimiento en libro_mayor y actualiza los saldos de las
    cajas involucradas (origen y/o destino de tipo 'caja').
    """
    monto = a_decimal(monto)

    if monto <= 0:
        raise HTTPException(status_code=400, detail="El monto debe ser mayor que cero")

    if tipo not in TIPOS_MOVIMIENTO:
        raise HTTPException(status_code=400, detail=f"Tipo de movimiento inválido: {tipo}")

    if naturaleza not in ("fisica", "contable"):
        raise HTTPException(status_code=400, detail=f"Naturaleza inválida: {naturaleza}")

    if origen_tipo == "caja" and destino_tipo == "caja" and origen_id == destino_id:
        raise HTTPException(status_code=400, detail="El origen y el destino no pueden ser la misma caja")

    _validar_clave_libre(db, clave_operacion)

    ids_caja = []
    if origen_tipo == "caja":
        ids_caja.append(origen_id)
    if destino_tipo == "caja":
        ids_caja.append(destino_id)

    cajas = bloquear_cajas(db, ids_caja)

    # Salida de la caja de origen.
    if origen_tipo == "caja":
        caja_origen = cajas[origen_id]
        nuevo_saldo = a_decimal(caja_origen.saldo_actual) - monto

        if nuevo_saldo < 0:
            permitido = (
                caja_origen.permite_negativo
                and tipo in TIPOS_QUE_PERMITEN_NEGATIVO
            )

            if not permitido:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Saldo insuficiente en {caja_origen.nombre}: "
                        f"disponible ${a_decimal(caja_origen.saldo_actual)}, "
                        f"requerido ${monto}"
                    ),
                )

        caja_origen.saldo_actual = nuevo_saldo

    # Entrada a la caja de destino.
    if destino_tipo == "caja":
        caja_destino = cajas[destino_id]
        caja_destino.saldo_actual = a_decimal(caja_destino.saldo_actual) + monto

    movimiento = LibroMayor(
        fecha=ahora_utc(),
        tipo_movimiento=tipo,
        naturaleza=naturaleza,
        origen_tipo=origen_tipo,
        origen_id=origen_id,
        destino_tipo=destino_tipo,
        destino_id=destino_id,
        monto=monto,
        id_usuario=id_usuario,
        id_compra=id_compra,
        id_pago_compra=id_pago_compra,
        referencia_tipo=referencia_tipo,
        referencia_id=referencia_id,
        concepto=concepto,
        observaciones=observaciones,
        estado="activo",
        clave_operacion=clave_operacion,
        id_movimiento_revertido=id_movimiento_revertido,
    )

    db.add(movimiento)
    db.flush()

    return movimiento


def acreditar_caja(
    db: Session,
    *,
    id_caja: int,
    monto,
    tipo: str,
    id_usuario: int,
    origen_tipo: str = "externo",
    origen_id: Optional[int] = None,
    **extra,
) -> LibroMayor:
    """Entrada de dinero a una caja (venta, abono, devolución...)."""
    return registrar_movimiento(
        db,
        tipo=tipo,
        origen_tipo=origen_tipo,
        origen_id=origen_id,
        destino_tipo="caja",
        destino_id=id_caja,
        monto=monto,
        id_usuario=id_usuario,
        **extra,
    )


def debitar_caja(
    db: Session,
    *,
    id_caja: int,
    monto,
    tipo: str,
    id_usuario: int,
    destino_tipo: str,
    destino_id: Optional[int] = None,
    **extra,
) -> LibroMayor:
    """Salida de dinero de una caja (pago a tercero, envío, compra...)."""
    return registrar_movimiento(
        db,
        tipo=tipo,
        origen_tipo="caja",
        origen_id=id_caja,
        destino_tipo=destino_tipo,
        destino_id=destino_id,
        monto=monto,
        id_usuario=id_usuario,
        **extra,
    )


def transferir_entre_cajas(
    db: Session,
    *,
    id_caja_origen: int,
    id_caja_destino: int,
    monto,
    tipo: str,
    id_usuario: int,
    naturaleza: str = "fisica",
    **extra,
) -> LibroMayor:
    """
    Transferencia entre cajas en una sola fila del libro mayor (el
    origen y el destino quedan relacionados en el mismo movimiento).
    """
    return registrar_movimiento(
        db,
        tipo=tipo,
        origen_tipo="caja",
        origen_id=id_caja_origen,
        destino_tipo="caja",
        destino_id=id_caja_destino,
        monto=monto,
        id_usuario=id_usuario,
        naturaleza=naturaleza,
        **extra,
    )


# ============================================================
# CORRECCIONES (SOLO ADMINISTRADOR, VALIDADO EN EL ROUTER)
# ============================================================

def registrar_ajuste(
    db: Session,
    *,
    id_caja: int,
    monto,
    id_usuario: int,
    motivo: str,
    referencia_tipo: Optional[str] = None,
    referencia_id: Optional[int] = None,
    clave_operacion: Optional[str] = None,
) -> LibroMayor:
    """
    Ajuste manual de saldo. monto > 0 aumenta la caja; monto < 0 la
    disminuye (exige saldo suficiente: un ajuste no puede dejar una caja
    en negativo).
    """
    monto = a_decimal(monto)

    if monto == 0:
        raise HTTPException(status_code=400, detail="El ajuste no puede ser cero")

    if not motivo or not motivo.strip():
        raise HTTPException(status_code=400, detail="El ajuste requiere un motivo")

    extra = dict(
        concepto=motivo.strip(),
        referencia_tipo=referencia_tipo,
        referencia_id=referencia_id,
        clave_operacion=clave_operacion,
    )

    if monto > 0:
        return acreditar_caja(
            db,
            id_caja=id_caja,
            monto=monto,
            tipo="ajuste",
            id_usuario=id_usuario,
            origen_tipo="ajuste",
            **extra,
        )

    return debitar_caja(
        db,
        id_caja=id_caja,
        monto=-monto,
        tipo="ajuste",
        id_usuario=id_usuario,
        destino_tipo="ajuste",
        **extra,
    )


def revertir_movimiento(
    db: Session,
    *,
    id_movimiento: int,
    id_usuario: int,
    motivo: str,
) -> LibroMayor:
    """
    Registra el movimiento inverso de uno existente. El original se
    conserva; la relación queda en id_movimiento_revertido (único, por
    lo que un movimiento solo puede revertirse una vez).
    """
    if not motivo or not motivo.strip():
        raise HTTPException(status_code=400, detail="La reversión requiere un motivo")

    original = (
        db.query(LibroMayor)
        .filter(LibroMayor.id_movimiento == id_movimiento)
        .with_for_update()
        .first()
    )

    if not original:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado")

    if original.estado != "activo":
        raise HTTPException(status_code=400, detail="Solo se pueden revertir movimientos activos")

    if original.tipo_movimiento == "reversion":
        raise HTTPException(status_code=400, detail="No se puede revertir una reversión")

    ya_revertido = (
        db.query(LibroMayor.id_movimiento)
        .filter(LibroMayor.id_movimiento_revertido == original.id_movimiento)
        .first()
    )

    if ya_revertido:
        raise HTTPException(status_code=409, detail="El movimiento ya fue revertido")

    return registrar_movimiento(
        db,
        tipo="reversion",
        origen_tipo=original.destino_tipo,
        origen_id=original.destino_id,
        destino_tipo=original.origen_tipo,
        destino_id=original.origen_id,
        monto=original.monto,
        id_usuario=id_usuario,
        naturaleza=original.naturaleza,
        referencia_tipo=original.referencia_tipo,
        referencia_id=original.referencia_id,
        concepto=f"Reversión del movimiento {original.id_movimiento}: {motivo.strip()}",
        id_compra=original.id_compra,
        id_pago_compra=original.id_pago_compra,
        id_movimiento_revertido=original.id_movimiento,
    )


# ============================================================
# CONSULTAS Y RECONSTRUCCIÓN
# ============================================================

def saldo_segun_libro(db: Session, id_caja: int) -> Decimal:
    """Saldo de una caja reconstruido desde el libro mayor (movimientos activos)."""
    entradas = case(
        (
            (LibroMayor.destino_tipo == "caja") & (LibroMayor.destino_id == id_caja),
            LibroMayor.monto,
        ),
        else_=0,
    )

    salidas = case(
        (
            (LibroMayor.origen_tipo == "caja") & (LibroMayor.origen_id == id_caja),
            LibroMayor.monto,
        ),
        else_=0,
    )

    resultado = (
        db.query(func.coalesce(func.sum(entradas - salidas), 0))
        .filter(LibroMayor.estado == "activo")
        .scalar()
    )

    return a_decimal(resultado)


def verificar_consistencia_cajas(db: Session) -> dict:
    """
    Compara cajas.saldo_actual con el saldo reconstruido desde el libro
    mayor. Devuelve {id_caja: {"saldo_actual", "saldo_libro", "coincide"}}.
    """
    resultado = {}

    for caja in db.query(Caja).order_by(Caja.id_caja).all():
        saldo_actual = a_decimal(caja.saldo_actual)
        saldo_libro = saldo_segun_libro(db, caja.id_caja)

        resultado[caja.id_caja] = {
            "saldo_actual": saldo_actual,
            "saldo_libro": saldo_libro,
            "coincide": saldo_actual == saldo_libro,
        }

    return resultado
