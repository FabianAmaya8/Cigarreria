"""
Cierres por turno (REGLAS.md §11 y §12).

    - Una sola operación registra las tres cajas.
    - Por caja (arqueos_caja): apertura = saldo final del cierre anterior;
      entradas y salidas del libro mayor en el periodo; saldo teórico.
      El teórico debe coincidir con cajas.saldo_actual (si no, hay un
      movimiento fuera del servicio de dinero y el cierre se rechaza).
    - Composición por método de pago (cierre_metodos_pago): recibido,
      vueltas y neto de pagos_venta en el periodo. Es global.
    - Efectivo estimado del periodo (regla F2).
    - Conteo físico opcional por caja en ambos turnos (solo efectivo,
      informativo; p. ej. contar Recargas y Chance en la mañana y dejar
      Principal sin contar). El total contado y la diferencia global
      (total contado - efectivo estimado) solo se guardan cuando se
      cuentan las tres cajas, porque el efectivo estimado es global.
    - Noche: envío opcional de un monto global desde Principal a
      bolsillos (exige saldo suficiente). No depende del conteo.
    - Las diferencias no modifican saldos; la corrección es un ajuste
      explícito del administrador.
    - Encadenamiento: id_cierre_anterior es único y solo hay un primer
      cierre, por lo que un cierre no puede registrarse dos veces sobre
      el mismo periodo.

Corte del periodo:
    - Libro mayor: por id (id_movimiento_desde, id_movimiento_hasta].
    - pagos_venta y ventas: por tiempo (periodo_desde, periodo_hasta].
      Antes de terminar se espera a que cambie el segundo, mientras se
      mantienen bloqueadas las cajas, para que ningún pago posterior
      reciba la misma marca de tiempo que periodo_hasta.
"""
import time as reloj
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.core.tiempo import ahora_utc, fecha_negocio
from app.models.arqueos_caja import ArqueoCaja
from app.models.cajas import Caja
from app.models.cierre_dia import CierreDia
from app.models.cierre_metodos_pago import CierreMetodoPago
from app.models.libro_mayor import LibroMayor
from app.models.pagos_venta import PagoVenta
from app.models.ventas import Venta
from app.services import dinero_service as dinero
from app.services.bolsillos_service import DISPONIBLE, CambioDisponible
from app.services.dinero_service import (
    CAJA_CHANCE,
    CAJA_PRINCIPAL,
    CAJA_RECARGAS,
    a_decimal,
)
from app.services.efectivo_service import calcular_efectivo_estimado, obtener_ultimo_cierre
from app.services.gastos_service import total_gastos_periodo

CAJAS_CIERRE = (CAJA_PRINCIPAL, CAJA_CHANCE, CAJA_RECARGAS)


@dataclass
class ResultadoCierre:
    cierre: CierreDia
    cambios_redis: List[CambioDisponible] = field(default_factory=list)


# ============================================================
# CÁLCULOS DEL PERIODO
# ============================================================

def _movimientos_caja(db: Session, id_caja: int, id_desde: int, id_hasta: int):
    """Entradas y salidas de una caja en el rango de ids (desde, hasta]."""
    entradas = case(
        ((LibroMayor.destino_tipo == "caja") & (LibroMayor.destino_id == id_caja), LibroMayor.monto),
        else_=0,
    )
    salidas = case(
        ((LibroMayor.origen_tipo == "caja") & (LibroMayor.origen_id == id_caja), LibroMayor.monto),
        else_=0,
    )

    fila = (
        db.query(
            func.coalesce(func.sum(entradas), 0),
            func.coalesce(func.sum(salidas), 0),
        )
        .filter(
            LibroMayor.estado == "activo",
            LibroMayor.id_movimiento > id_desde,
            LibroMayor.id_movimiento <= id_hasta,
        )
        .one()
    )

    return a_decimal(fila[0]), a_decimal(fila[1])


def _aperturas(db: Session, ultimo: Optional[CierreDia]) -> Dict[int, Decimal]:
    """Saldo de apertura de cada caja: saldo final del cierre anterior."""
    if ultimo is None:
        return {id_caja: Decimal("0.00") for id_caja in CAJAS_CIERRE}

    arqueos = {a.id_caja: a for a in db.query(ArqueoCaja).filter_by(id_cierre=ultimo.id_cierre).all()}

    return {
        id_caja: a_decimal(arqueos[id_caja].saldo_final) if id_caja in arqueos else Decimal("0.00")
        for id_caja in CAJAS_CIERRE
    }


def _filtro_periodo(consulta, columna, desde, hasta):
    if desde is not None:
        consulta = consulta.filter(columna > desde)
    return consulta.filter(columna <= hasta)


def _metodos_periodo(db: Session, desde, hasta) -> List[tuple]:
    """(id_metodo, recibido, vueltas) de pagos_venta en el periodo."""
    recibido = func.coalesce(func.sum(case((PagoVenta.tipo == "pago", PagoVenta.monto), else_=0)), 0)
    vueltas = func.coalesce(func.sum(case((PagoVenta.tipo == "vuelto", PagoVenta.monto), else_=0)), 0)

    consulta = db.query(PagoVenta.id_metodo, recibido, vueltas)
    consulta = _filtro_periodo(consulta, PagoVenta.fecha, desde, hasta)

    return [
        (id_metodo, a_decimal(total_recibido), a_decimal(total_vueltas))
        for id_metodo, total_recibido, total_vueltas in consulta.group_by(PagoVenta.id_metodo).all()
    ]


def _total_ventas(db: Session, desde, hasta) -> Decimal:
    consulta = db.query(func.coalesce(func.sum(Venta.total), 0)).filter(Venta.estado == "pagada")
    return a_decimal(_filtro_periodo(consulta, Venta.fecha_venta, desde, hasta).scalar())


def _total_abonos(db: Session, id_desde: int, id_hasta: int) -> Decimal:
    total = (
        db.query(func.coalesce(func.sum(LibroMayor.monto), 0))
        .filter(
            LibroMayor.tipo_movimiento == "abono_deuda",
            LibroMayor.estado == "activo",
            LibroMayor.id_movimiento > id_desde,
            LibroMayor.id_movimiento <= id_hasta,
        )
        .scalar()
    )
    return a_decimal(total)


def _esperar_cambio_de_segundo(marca) -> None:
    """Espera (máximo 1 s) a que el reloj UTC supere el segundo de 'marca'."""
    while ahora_utc().replace(microsecond=0) <= marca:
        reloj.sleep(0.05)


# ============================================================
# ESTADO DEL TURNO EN CURSO (SIN GUARDAR)
# ============================================================

def resumen_turno_actual(db: Session) -> dict:
    """Vista previa del turno en curso: lo que registraría un cierre ahora."""
    ultimo = obtener_ultimo_cierre(db)
    desde = ultimo.periodo_hasta if ultimo else None
    hasta = ahora_utc().replace(microsecond=0)
    id_desde = (ultimo.id_movimiento_hasta or 0) if ultimo else 0
    id_hasta = db.query(func.coalesce(func.max(LibroMayor.id_movimiento), 0)).scalar()

    aperturas = _aperturas(db, ultimo)
    cajas = []

    for id_caja in CAJAS_CIERRE:
        caja = db.get(Caja, id_caja)
        entradas, salidas = _movimientos_caja(db, id_caja, id_desde, id_hasta)
        cajas.append({
            "id_caja": id_caja,
            "caja": caja.nombre,
            "saldo_apertura": aperturas[id_caja],
            "entradas": entradas,
            "salidas": salidas,
            "saldo_teorico": aperturas[id_caja] + entradas - salidas,
            "saldo_actual": a_decimal(caja.saldo_actual),
        })

    efectivo = calcular_efectivo_estimado(db, hasta=hasta)

    return {
        "id_ultimo_cierre": ultimo.id_cierre if ultimo else None,
        "turno_ultimo_cierre": ultimo.turno if ultimo else None,
        "periodo_desde": desde,
        "cajas": cajas,
        "metodos_pago": _metodos_periodo(db, desde, hasta),
        "total_ventas": _total_ventas(db, desde, hasta),
        "total_abonos": _total_abonos(db, id_desde, id_hasta),
        "total_gastos": total_gastos_periodo(db, id_desde, id_hasta),
        "efectivo": efectivo,
    }


# ============================================================
# REGISTRAR CIERRE
# ============================================================

def registrar_cierre(
    db: Session,
    *,
    turno: str,
    id_usuario: int,
    monto_envio_bolsillos=None,
    efectivo_contado: Optional[Dict[int, Decimal]] = None,
    observaciones: Optional[str] = None,
    esperar_segundo: bool = True,
) -> ResultadoCierre:
    """
    efectivo_contado: {id_caja: efectivo contado} de las cajas contadas
    (una, dos o las tres), o None si no se hizo conteo.
    """
    if turno not in ("manana", "noche"):
        raise HTTPException(status_code=400, detail="El turno debe ser 'manana' o 'noche'")

    envio = a_decimal(monto_envio_bolsillos or 0)

    if envio < 0:
        raise HTTPException(status_code=400, detail="El envío a bolsillos no puede ser negativo")

    if efectivo_contado is not None:
        efectivo_contado = {int(k): a_decimal(v) for k, v in efectivo_contado.items()}

        if not efectivo_contado or not set(efectivo_contado) <= set(CAJAS_CIERRE):
            raise HTTPException(
                status_code=400,
                detail="El conteo físico solo puede incluir Principal, Recargas y Chance",
            )

        if any(valor < 0 for valor in efectivo_contado.values()):
            raise HTTPException(status_code=400, detail="El efectivo contado no puede ser negativo")

    if turno == "manana" and envio > 0:
        raise HTTPException(
            status_code=400,
            detail="El cierre de mañana no admite envío a bolsillos",
        )

    # Candado del turno: las tres cajas en orden de id.
    cajas = dinero.bloquear_cajas(db, CAJAS_CIERRE)

    ultimo = obtener_ultimo_cierre(db)
    desde = ultimo.periodo_hasta if ultimo else None
    hasta = ahora_utc().replace(microsecond=0)

    if desde is not None and hasta <= desde:
        raise HTTPException(status_code=409, detail="Ya se registró un cierre en este mismo instante")

    id_desde = (ultimo.id_movimiento_hasta or 0) if ultimo else 0
    id_hasta_antes_envio = db.query(func.coalesce(func.max(LibroMayor.id_movimiento), 0)).scalar()

    aperturas = _aperturas(db, ultimo)
    datos_cajas = {}

    for id_caja in CAJAS_CIERRE:
        entradas, salidas = _movimientos_caja(db, id_caja, id_desde, id_hasta_antes_envio)
        teorico = aperturas[id_caja] + entradas - salidas
        actual = a_decimal(cajas[id_caja].saldo_actual)

        if teorico != actual:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Inconsistencia en {cajas[id_caja].nombre}: saldo teórico ${teorico} "
                    f"distinto del saldo registrado ${actual}. Revise los movimientos antes de cerrar."
                ),
            )

        datos_cajas[id_caja] = (entradas, salidas, teorico)

    efectivo = calcular_efectivo_estimado(db, hasta=hasta)

    # El total y la diferencia solo tienen sentido con las tres cajas contadas.
    conteo_completo = efectivo_contado is not None and set(efectivo_contado) == set(CAJAS_CIERRE)
    contado_total = sum(efectivo_contado.values(), Decimal("0.00")) if conteo_completo else None
    saldo_principal = datos_cajas[CAJA_PRINCIPAL][2]

    cierre = CierreDia(
        turno=turno,
        fecha=fecha_negocio(hasta),
        periodo_desde=desde,
        periodo_hasta=hasta,
        id_movimiento_hasta=id_hasta_antes_envio or None,
        id_cierre_anterior=ultimo.id_cierre if ultimo else None,
        total_ventas=_total_ventas(db, desde, hasta),
        total_abonos=_total_abonos(db, id_desde, id_hasta_antes_envio),
        total_gastos=total_gastos_periodo(db, id_desde, id_hasta_antes_envio),
        cantidad_a_dejar=(saldo_principal - envio) if turno == "noche" else None,
        total_enviado_bolsillos=envio,
        efectivo_inicial=efectivo.efectivo_inicial,
        entradas_efectivo=efectivo.entradas,
        salidas_efectivo=efectivo.salidas,
        efectivo_estimado=efectivo.estimado,
        efectivo_contado_total=contado_total,
        diferencia_efectivo=(contado_total - efectivo.estimado) if contado_total is not None else None,
        id_usuario=id_usuario,
        fecha_cierre=ahora_utc(),
        observaciones=observaciones,
    )
    db.add(cierre)
    db.flush()

    cambios_redis = []

    # Envío nocturno desde Principal (exige saldo suficiente).
    if envio > 0:
        asiento = dinero.debitar_caja(
            db,
            id_caja=CAJA_PRINCIPAL,
            monto=envio,
            tipo="envio_bolsillos",
            id_usuario=id_usuario,
            destino_tipo=DISPONIBLE,
            referencia_tipo="cierre",
            referencia_id=cierre.id_cierre,
            concepto=f"Envío a bolsillos del cierre {cierre.id_cierre}",
            clave_operacion=f"envio_cierre:{cierre.id_cierre}",
        )
        # El envío pertenece a este periodo.
        cierre.id_movimiento_hasta = asiento.id_movimiento
        cambios_redis.append(CambioDisponible(id_movimiento=asiento.id_movimiento, variacion=envio))

    for id_caja in CAJAS_CIERRE:
        entradas, salidas, teorico = datos_cajas[id_caja]
        enviado = envio if id_caja == CAJA_PRINCIPAL else Decimal("0.00")

        db.add(
            ArqueoCaja(
                id_cierre=cierre.id_cierre,
                id_caja=id_caja,
                saldo_apertura=aperturas[id_caja],
                entradas=entradas,
                salidas=salidas,
                saldo_cierre=teorico,
                enviado_bolsillos=enviado,
                saldo_final=teorico - enviado,
                efectivo_contado=efectivo_contado.get(id_caja) if efectivo_contado else None,
            )
        )

    for id_metodo, recibido, vueltas in _metodos_periodo(db, desde, hasta):
        db.add(
            CierreMetodoPago(
                id_cierre=cierre.id_cierre,
                id_metodo_pago=id_metodo,
                total_recibido=recibido,
                total_vueltas=vueltas,
                total=recibido - vueltas,
            )
        )

    db.flush()

    if esperar_segundo:
        _esperar_cambio_de_segundo(hasta)

    return ResultadoCierre(cierre=cierre, cambios_redis=cambios_redis)
