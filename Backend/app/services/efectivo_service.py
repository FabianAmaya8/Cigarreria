"""
Efectivo estimado del turno (regla F2, REGLAS.md §8.6).

Efectivo estimado = efectivo inicial + entradas en efectivo - salidas
en efectivo.

    - Entradas: filas 'pago' de pagos_venta con métodos es_efectivo
      (ventas y abonos) posteriores al último cierre.
    - Salidas: filas 'vuelto' (vueltas en efectivo entregadas por un
      pago recibido con otro método) posteriores al último cierre.
    - Gastos pagados con un método de efectivo (REGLAS §8.9): salen en
      el turno en que se registran; si se anulan, el efectivo vuelve a
      entrar en el turno en que se anula.
    - Efectivo inicial: total contado en el último cierre si hubo
      conteo; si no, el efectivo estimado de ese cierre. Sin cierres: 0.
    - Pagos a terceros y envíos a bolsillos no tienen método y no
      entran en el cálculo.

Es independiente del saldo contable de las cajas: nunca se usa el saldo
de Principal como si fuera el efectivo físico.

Partición por tiempo: un pago pertenece al periodo de un cierre si
fecha <= periodo_hasta del cierre; si no, al turno en curso. El cierre
(fase 8) garantiza que ningún pago posterior reciba la misma marca de
tiempo que su periodo_hasta.
"""
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.cierre_dia import CierreDia
from app.models.gastos import Gasto
from app.models.metodos_pago import MetodoPago
from app.models.pagos_venta import PagoVenta
from app.services.dinero_service import a_decimal


@dataclass
class ResumenEfectivo:
    efectivo_inicial: Decimal
    entradas: Decimal
    salidas: Decimal
    estimado: Decimal
    # Gastos en efectivo del turno, netos de anulaciones (ya incluidos
    # en salidas y entradas).
    gastos: Decimal
    desde: Optional[datetime]
    id_ultimo_cierre: Optional[int]


def obtener_ultimo_cierre(db: Session) -> Optional[CierreDia]:
    return db.query(CierreDia).order_by(CierreDia.id_cierre.desc()).first()


def efectivo_inicial_de(cierre: Optional[CierreDia]) -> Decimal:
    if cierre is None:
        return Decimal("0.00")

    if cierre.efectivo_contado_total is not None:
        return a_decimal(cierre.efectivo_contado_total)

    return a_decimal(cierre.efectivo_estimado)


def _suma_efectivo(db: Session, tipo: str, desde: Optional[datetime], hasta: Optional[datetime]) -> Decimal:
    consulta = (
        db.query(func.coalesce(func.sum(PagoVenta.monto), 0))
        .join(MetodoPago, MetodoPago.id_metodo == PagoVenta.id_metodo)
        .filter(
            MetodoPago.es_efectivo.is_(True),
            PagoVenta.tipo == tipo,
        )
    )

    if desde is not None:
        consulta = consulta.filter(PagoVenta.fecha > desde)

    if hasta is not None:
        consulta = consulta.filter(PagoVenta.fecha <= hasta)

    return a_decimal(consulta.scalar())


def _suma_gastos_efectivo(db: Session, columna_fecha, desde: Optional[datetime], hasta: Optional[datetime]) -> Decimal:
    """Gastos en efectivo por fecha de registro o de anulación."""
    consulta = (
        db.query(func.coalesce(func.sum(Gasto.monto), 0))
        .join(MetodoPago, MetodoPago.id_metodo == Gasto.id_metodo)
        .filter(MetodoPago.es_efectivo.is_(True), columna_fecha.isnot(None))
    )

    if desde is not None:
        consulta = consulta.filter(columna_fecha > desde)

    if hasta is not None:
        consulta = consulta.filter(columna_fecha <= hasta)

    return a_decimal(consulta.scalar())


def calcular_efectivo_estimado(db: Session, hasta: Optional[datetime] = None) -> ResumenEfectivo:
    """
    Efectivo estimado del turno en curso (desde el último cierre). Con
    'hasta' se limita el periodo (lo usa el cierre).
    """
    ultimo = obtener_ultimo_cierre(db)
    desde = ultimo.periodo_hasta if ultimo else None

    inicial = efectivo_inicial_de(ultimo)
    gastos = _suma_gastos_efectivo(db, Gasto.fecha, desde, hasta)
    anulaciones = _suma_gastos_efectivo(db, Gasto.fecha_anulacion, desde, hasta)
    entradas = _suma_efectivo(db, "pago", desde, hasta) + anulaciones
    salidas = _suma_efectivo(db, "vuelto", desde, hasta) + gastos

    return ResumenEfectivo(
        efectivo_inicial=inicial,
        entradas=entradas,
        salidas=salidas,
        estimado=inicial + entradas - salidas,
        gastos=gastos - anulaciones,
        desde=desde,
        id_ultimo_cierre=ultimo.id_cierre if ultimo else None,
    )


def validar_efectivo_para_vueltas(db: Session, salida_efectivo) -> None:
    """
    Comprueba que el efectivo estimado alcance para entregar las vueltas
    que salen del efectivo existente (fila 'vuelto').
    """
    salida_efectivo = a_decimal(salida_efectivo)

    if salida_efectivo <= 0:
        return

    estimado = calcular_efectivo_estimado(db).estimado

    if estimado < salida_efectivo:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Efectivo insuficiente para entregar las vueltas: "
                f"estimado ${estimado}, requerido ${salida_efectivo}"
            ),
        )
