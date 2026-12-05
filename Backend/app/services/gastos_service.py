"""
Gastos pagados con dinero de la caja Principal (REGLAS.md §8.9).

    - Un gasto es una salida de Principal en el libro mayor (tipo
      'gasto', destino 'gasto') más su registro en la tabla gastos, con
      la descripción libre y el método con que se pagó.
    - Si el método es de efectivo, el gasto también resta del efectivo
      estimado del turno y se valida que ese efectivo alcance.
    - Lo registran administrador y vendedor. Solo el administrador lo
      anula: se registra el movimiento inverso y el gasto queda
      'anulado' (nunca se borra). Si era en efectivo, la anulación
      vuelve a sumar ese efectivo en el turno en que se hace.
    - El cierre guarda el total de gastos vigentes del turno.
"""
from decimal import Decimal
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.gastos import Gasto
from app.models.metodos_pago import MetodoPago
from app.services import dinero_service as dinero
from app.services.dinero_service import CAJA_PRINCIPAL, a_decimal
from app.services.efectivo_service import calcular_efectivo_estimado


def registrar_gasto(
    db: Session,
    *,
    descripcion: str,
    monto,
    id_metodo: int,
    id_usuario: int,
    clave_operacion: Optional[str] = None,
) -> Gasto:
    """Registra el gasto y su salida de Principal (sin commit)."""
    descripcion = (descripcion or "").strip()
    monto = a_decimal(monto)

    if not descripcion:
        raise HTTPException(status_code=400, detail="El gasto requiere una descripción")

    if monto <= 0:
        raise HTTPException(status_code=400, detail="El monto del gasto debe ser mayor que cero")

    if clave_operacion and db.query(Gasto.id_gasto).filter(Gasto.clave_operacion == clave_operacion).first():
        raise HTTPException(status_code=409, detail="El gasto ya fue registrado anteriormente")

    metodo = db.get(MetodoPago, id_metodo)

    if not metodo or not metodo.activo:
        raise HTTPException(status_code=400, detail="Método de pago no válido")

    # Se bloquea Principal antes de calcular el efectivo: así ningún otro
    # gasto o cierre cambia el efectivo mientras se valida.
    dinero.bloquear_cajas(db, [CAJA_PRINCIPAL])

    if metodo.es_efectivo:
        estimado = calcular_efectivo_estimado(db).estimado
        if estimado < monto:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Efectivo insuficiente para el gasto: "
                    f"estimado ${estimado}, requerido ${monto}"
                ),
            )

    movimiento = dinero.debitar_caja(
        db,
        id_caja=CAJA_PRINCIPAL,
        monto=monto,
        tipo="gasto",
        id_usuario=id_usuario,
        destino_tipo="gasto",
        concepto=f"Gasto: {descripcion}"[:255],
        observaciones=f"Pagado con {metodo.nombre}",
        referencia_tipo="gasto",
        clave_operacion=f"gasto:{clave_operacion}" if clave_operacion else None,
    )

    gasto = Gasto(
        fecha=movimiento.fecha,
        descripcion=descripcion,
        monto=monto,
        id_metodo=metodo.id_metodo,
        id_usuario=id_usuario,
        id_movimiento=movimiento.id_movimiento,
        estado="activo",
        clave_operacion=clave_operacion,
    )
    db.add(gasto)
    db.flush()

    movimiento.referencia_id = gasto.id_gasto

    return gasto


def anular_gasto(
    db: Session,
    *,
    id_gasto: int,
    id_usuario: int,
    motivo: str,
) -> Gasto:
    """Anula un gasto con el movimiento inverso (sin commit)."""
    motivo = (motivo or "").strip()

    if not motivo:
        raise HTTPException(status_code=400, detail="La anulación requiere un motivo")

    gasto = (
        db.query(Gasto)
        .filter(Gasto.id_gasto == id_gasto)
        .with_for_update()
        .first()
    )

    if not gasto:
        raise HTTPException(status_code=404, detail="Gasto no encontrado")

    if gasto.estado != "activo":
        raise HTTPException(status_code=400, detail="El gasto ya está anulado")

    reversion = dinero.revertir_movimiento(
        db,
        id_movimiento=gasto.id_movimiento,
        id_usuario=id_usuario,
        motivo=f"Anulación del gasto {gasto.id_gasto}: {motivo}",
    )

    gasto.estado = "anulado"
    gasto.fecha_anulacion = reversion.fecha
    gasto.id_usuario_anulacion = id_usuario
    gasto.motivo_anulacion = motivo[:255]
    gasto.id_movimiento_reversion = reversion.id_movimiento
    db.flush()

    return gasto


def total_gastos_periodo(db: Session, id_desde: int, id_hasta: int) -> Decimal:
    """
    Gastos registrados en el rango del libro mayor (id_desde, id_hasta]
    que seguían vigentes al final del rango.
    """
    total = (
        db.query(func.coalesce(func.sum(Gasto.monto), 0))
        .filter(
            Gasto.id_movimiento > id_desde,
            Gasto.id_movimiento <= id_hasta,
            or_(
                Gasto.id_movimiento_reversion.is_(None),
                Gasto.id_movimiento_reversion > id_hasta,
            ),
        )
        .scalar()
    )
    return a_decimal(total)
