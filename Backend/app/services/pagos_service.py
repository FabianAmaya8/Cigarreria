"""
Pagos por método (ventas y abonos) y cálculo de vueltas.

Los métodos de pago son solo una referencia informativa: no determinan
la caja de destino ni afectan los saldos contables (REGLAS.md §8).

Regla F1 de vueltas:
    - Se registra lo recibido por su método.
    - Si las vueltas salen del mismo método (efectivo con efectivo), se
      registra el neto recibido, sin fila adicional.
    - Si salen de otro método (pago electrónico mayor al total), se
      registra el pago completo y una fila 'vuelto' en efectivo.
    - Las vueltas siempre se entregan en efectivo. No se rechaza un pago
      electrónico superior al total.
"""
from dataclasses import dataclass, field
from decimal import Decimal
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.tiempo import ahora_utc
from app.models.metodos_pago import MetodoPago
from app.models.pagos_venta import PagoVenta
from app.services.dinero_service import a_decimal


@dataclass
class PagoRecibido:
    """Dinero entregado por el cliente con un método."""
    id_metodo: int
    monto: Decimal


@dataclass
class FilaPago:
    """Fila a guardar en pagos_venta."""
    id_metodo: int
    tipo: str          # 'pago' | 'vuelto'
    monto: Decimal


@dataclass
class ResultadoPagos:
    total: Decimal
    total_recibido: Decimal
    vueltas: Decimal
    # Vueltas que salen del efectivo existente en caja (fila 'vuelto').
    # Es lo que se valida contra el efectivo estimado (regla F2).
    salida_efectivo: Decimal
    filas: List[FilaPago] = field(default_factory=list)


def _metodos_activos(db: Session, ids: List[int]) -> dict:
    metodos = (
        db.query(MetodoPago)
        .filter(MetodoPago.id_metodo.in_(ids))
        .all()
    )

    encontrados = {m.id_metodo: m for m in metodos}

    for id_metodo in ids:
        metodo = encontrados.get(id_metodo)

        if not metodo:
            raise HTTPException(status_code=400, detail=f"El método de pago {id_metodo} no existe")

        if metodo.activo is False:
            raise HTTPException(status_code=400, detail=f"El método de pago {metodo.nombre} está inactivo")

    return encontrados


def obtener_metodo_efectivo(db: Session) -> MetodoPago:
    """Método con es_efectivo = TRUE (no se asume un id fijo)."""
    metodo = (
        db.query(MetodoPago)
        .filter(MetodoPago.es_efectivo.is_(True), MetodoPago.activo.is_(True))
        .order_by(MetodoPago.id_metodo)
        .first()
    )

    if not metodo:
        raise HTTPException(status_code=500, detail="No hay un método de pago de efectivo configurado")

    return metodo


def calcular_pagos(db: Session, pagos: List[PagoRecibido], total) -> ResultadoPagos:
    """
    Valida los pagos recibidos contra el total y construye las filas de
    pagos_venta aplicando la regla F1. No escribe en la base.
    """
    total = a_decimal(total)

    if total <= 0:
        raise HTTPException(status_code=400, detail="El total a pagar debe ser mayor que cero")

    if not pagos:
        raise HTTPException(status_code=400, detail="Debe registrar al menos un pago")

    # Agrupar por método conservando el orden de llegada.
    recibido_por_metodo = {}
    for pago in pagos:
        monto = a_decimal(pago.monto)

        if monto <= 0:
            raise HTTPException(status_code=400, detail="Los pagos deben ser mayores que cero")

        recibido_por_metodo[pago.id_metodo] = (
            recibido_por_metodo.get(pago.id_metodo, Decimal("0.00")) + monto
        )

    metodos = _metodos_activos(db, list(recibido_por_metodo))

    total_recibido = sum(recibido_por_metodo.values(), Decimal("0.00"))

    if total_recibido < total:
        raise HTTPException(
            status_code=400,
            detail=f"El pago (${total_recibido}) no cubre el total (${total})",
        )

    vueltas = total_recibido - total
    filas: List[FilaPago] = []

    # Las vueltas se descuentan primero del efectivo recibido (mismo
    # método: se registra el neto). Lo que falte sale del efectivo de la
    # caja y se registra como fila 'vuelto'.
    pendiente_vueltas = vueltas

    for id_metodo, recibido in recibido_por_metodo.items():
        if metodos[id_metodo].es_efectivo and pendiente_vueltas > 0:
            descuento = min(recibido, pendiente_vueltas)
            recibido = recibido - descuento
            pendiente_vueltas -= descuento

        if recibido > 0:
            filas.append(FilaPago(id_metodo=id_metodo, tipo="pago", monto=recibido))

    salida_efectivo = pendiente_vueltas

    if salida_efectivo > 0:
        efectivo = obtener_metodo_efectivo(db)
        filas.append(FilaPago(id_metodo=efectivo.id_metodo, tipo="vuelto", monto=salida_efectivo))

    neto = sum(
        (f.monto if f.tipo == "pago" else -f.monto for f in filas),
        Decimal("0.00"),
    )

    # Invariante: el neto registrado por métodos es exactamente el total.
    if neto != total:
        raise RuntimeError(f"Neto por métodos {neto} distinto del total {total}")

    return ResultadoPagos(
        total=total,
        total_recibido=total_recibido,
        vueltas=vueltas,
        salida_efectivo=salida_efectivo,
        filas=filas,
    )


def registrar_pagos(
    db: Session,
    resultado: ResultadoPagos,
    *,
    id_usuario: int,
    id_venta: Optional[int] = None,
    id_deuda: Optional[int] = None,
    observaciones: Optional[str] = None,
) -> List[PagoVenta]:
    """Guarda las filas de pagos_venta de una venta o de un abono."""
    if (id_venta is None) == (id_deuda is None):
        raise HTTPException(status_code=500, detail="El pago debe pertenecer a una venta o a una deuda")

    fecha = ahora_utc()
    registros = []

    for fila in resultado.filas:
        registro = PagoVenta(
            id_venta=id_venta,
            id_deuda=id_deuda,
            id_metodo=fila.id_metodo,
            tipo=fila.tipo,
            monto=fila.monto,
            id_usuario=id_usuario,
            fecha=fecha,
            observaciones=observaciones,
        )
        db.add(registro)
        registros.append(registro)

    db.flush()

    return registros
