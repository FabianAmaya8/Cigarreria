"""
Cobros: ventas del POS (fase 5), deudas y abonos (fase 6).

Reglas (REGLAS.md §6, §8 y §13):
    - ventas.total = total neto general (productos + adicionales +
      recargas + chance).
    - Cada concepto entra directamente a su caja: productos y adicionales
      a Principal, recargas a Recargas, chance a Chance. El método de
      pago no cambia la caja.
    - Recargas, chance y adicionales se guardan en conceptos_cobro.
    - Los pagos por método se guardan en pagos_venta con la regla F1 y
      las vueltas en efectivo se validan con el efectivo estimado (F2).
    - El token de la mesa es la clave_operacion de la venta: una mesa no
      puede registrarse dos veces.
    - Todo ocurre en la transacción del router (los servicios solo hacen
      flush).

Bloqueos: se bloquea siempre Principal (candado del turno, también lo
toma el cierre) y las cajas que reciben dinero, en orden de id.
"""
from dataclasses import dataclass
from decimal import Decimal
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.tiempo import ahora_utc
from app.models.conceptos_cobro import ConceptoCobro
from app.models.deudas import Deuda
from app.models.detalle_deuda import DetalleDeuda
from app.models.detalle_venta import DetalleVenta
from app.models.ventas import Venta
from app.services import dinero_service as dinero
from app.services.dinero_service import (
    CAJA_CHANCE,
    CAJA_PRINCIPAL,
    CAJA_RECARGAS,
    a_decimal,
)
from app.services.efectivo_service import validar_efectivo_para_vueltas
from app.services.pagos_service import PagoRecibido, calcular_pagos, registrar_pagos


@dataclass
class TotalesMesa:
    productos: Decimal
    adicionales: Decimal
    recargas: Decimal
    chance: Decimal

    @property
    def general(self) -> Decimal:
        return self.productos + self.adicionales + self.recargas + self.chance

    @property
    def principal(self) -> Decimal:
        """Lo que corresponde a Principal: productos + adicionales."""
        return self.productos + self.adicionales

    def por_caja(self) -> dict:
        return {
            CAJA_PRINCIPAL: self.principal,
            CAJA_RECARGAS: self.recargas,
            CAJA_CHANCE: self.chance,
        }


@dataclass
class ResultadoVenta:
    venta: Venta
    totales: TotalesMesa
    total_recibido: Decimal
    vueltas: Decimal


def calcular_totales_mesa(mesa: dict) -> TotalesMesa:
    def suma(lista, campo):
        return sum(
            (a_decimal(item.get(campo, 0)) for item in mesa.get(lista, [])),
            Decimal("0.00"),
        )

    return TotalesMesa(
        productos=suma("productos", "subtotal"),
        adicionales=suma("adicionales", "valor"),
        recargas=suma("recargas", "valor"),
        chance=suma("chance", "valor"),
    )


def validar_clave_mesa_libre(db: Session, clave_operacion: str) -> None:
    """Rechaza una mesa que ya fue registrada como venta o deuda."""
    if not clave_operacion:
        raise HTTPException(status_code=400, detail="La mesa no tiene un identificador de operación")

    venta = db.query(Venta.id_venta).filter(Venta.clave_operacion == clave_operacion).first()
    deuda = db.query(Deuda.id_deuda).filter(Deuda.clave_operacion == clave_operacion).first()

    if venta or deuda:
        raise HTTPException(status_code=409, detail="Esta mesa ya fue cerrada anteriormente")


def guardar_conceptos(
    db: Session,
    mesa: dict,
    *,
    id_venta: Optional[int] = None,
    id_deuda: Optional[int] = None,
) -> List[ConceptoCobro]:
    """Guarda recargas, chance y adicionales de la mesa con su caja."""
    fecha = ahora_utc()
    conceptos = []

    origenes = (
        ("recargas", "recarga", CAJA_RECARGAS),
        ("chance", "chance", CAJA_CHANCE),
        ("adicionales", "adicional", CAJA_PRINCIPAL),
    )

    for lista, tipo, id_caja in origenes:
        for item in mesa.get(lista, []):
            valor = a_decimal(item.get("valor"))

            if valor <= 0:
                continue

            concepto = ConceptoCobro(
                id_venta=id_venta,
                id_deuda=id_deuda,
                tipo=tipo,
                id_caja=id_caja,
                descripcion=(item.get("descripcion") or None),
                valor=valor,
                fecha=fecha,
            )
            db.add(concepto)
            conceptos.append(concepto)

    db.flush()

    return conceptos


def registrar_venta(
    db: Session,
    *,
    mesa: dict,
    pagos: List[PagoRecibido],
    id_usuario: int,
    observaciones: Optional[str] = None,
    descontar_inventario=None,
) -> ResultadoVenta:
    """
    Registra una mesa como venta pagada.

    descontar_inventario(db, productos, id_usuario, motivo) es la función
    del POS que descuenta el stock y registra los movimientos de
    inventario (se inyecta para no acoplar este servicio al router).
    """
    clave_operacion = mesa.get("token")
    validar_clave_mesa_libre(db, clave_operacion)

    totales = calcular_totales_mesa(mesa)

    if totales.general <= 0:
        raise HTTPException(status_code=400, detail="La mesa no tiene valores para cobrar")

    # Valida los pagos (regla F1) antes de tocar la base.
    resultado_pagos = calcular_pagos(db, pagos, totales.general)

    # Candado del turno y cajas que reciben dinero, en orden de id.
    cajas_con_valor = [c for c, monto in totales.por_caja().items() if monto > 0]
    dinero.bloquear_cajas(db, [CAJA_PRINCIPAL, *cajas_con_valor])

    # Regla F2: las vueltas que salen del efectivo existente.
    validar_efectivo_para_vueltas(db, resultado_pagos.salida_efectivo)

    venta = Venta(
        id_usuario=id_usuario,
        fecha_venta=ahora_utc(),
        total=totales.general,
        # Se guardan siempre, también cuando salen del mismo método con que
        # se pagó (en ese caso pagos_venta solo tiene el neto, regla F1).
        vueltas=resultado_pagos.vueltas,
        estado="pagada",
        observaciones=observaciones,
        clave_operacion=clave_operacion,
    )
    db.add(venta)
    db.flush()

    productos = mesa.get("productos", [])

    if productos:
        if descontar_inventario is None:
            raise HTTPException(status_code=500, detail="No se configuró el descuento de inventario")

        descontar_inventario(db, productos, id_usuario, f"Venta POS {venta.id_venta}")

        for item in productos:
            db.add(
                DetalleVenta(
                    id_venta=venta.id_venta,
                    id_producto=item["id_producto"],
                    id_presentacion=item["id_presentacion"],
                    factor_conversion=item["cantidad_base"],
                    cantidad=item["cantidad"],
                    precio_unitario=a_decimal(item["precio_unitario"]),
                )
            )

    guardar_conceptos(db, mesa, id_venta=venta.id_venta)

    registrar_pagos(
        db,
        resultado_pagos,
        id_usuario=id_usuario,
        id_venta=venta.id_venta,
        observaciones=observaciones,
    )

    # Distribución por concepto: una entrada por caja con importe.
    for id_caja, monto in totales.por_caja().items():
        if monto <= 0:
            continue

        dinero.acreditar_caja(
            db,
            id_caja=id_caja,
            monto=monto,
            tipo="venta",
            id_usuario=id_usuario,
            referencia_tipo="venta",
            referencia_id=venta.id_venta,
            concepto=f"Venta POS {venta.id_venta}",
            clave_operacion=f"venta:{clave_operacion}:caja:{id_caja}",
        )

    db.flush()

    return ResultadoVenta(
        venta=venta,
        totales=totales,
        total_recibido=resultado_pagos.total_recibido,
        vueltas=resultado_pagos.vueltas,
    )


# ============================================================
# DEUDAS (REGLAS.md §9)
# ============================================================

@dataclass
class ResultadoDeuda:
    deuda: Deuda
    totales: TotalesMesa


def registrar_deuda(
    db: Session,
    *,
    mesa: dict,
    id_cliente: int,
    id_usuario: int,
    observaciones: Optional[str] = None,
    descontar_inventario=None,
) -> ResultadoDeuda:
    """
    Registra una mesa como deuda del cliente.

    - total = saldo = total general (productos + adicionales + recargas
      + chance). El total nunca se modifica después.
    - No se pierden recargas, chance ni adicionales (conceptos_cobro).
    - Transferencias contables inmediatas desde Principal hacia
      Recargas y Chance por el valor de esos conceptos. Principal puede
      quedar negativa; la deuda no se rechaza por falta de saldo.
    - No hay pagos: no entra dinero del cliente.
    """
    clave_operacion = mesa.get("token")
    validar_clave_mesa_libre(db, clave_operacion)

    totales = calcular_totales_mesa(mesa)

    if totales.general <= 0:
        raise HTTPException(status_code=400, detail="La mesa no tiene valores para registrar la deuda")

    cajas_financiadas = [
        (CAJA_RECARGAS, totales.recargas),
        (CAJA_CHANCE, totales.chance),
    ]

    dinero.bloquear_cajas(
        db,
        [CAJA_PRINCIPAL, *[c for c, monto in cajas_financiadas if monto > 0]],
    )

    deuda = Deuda(
        id_usuario=id_cliente,
        id_usuario_registro=id_usuario,
        fecha=ahora_utc(),
        total=totales.general,
        saldo=totales.general,
        estado="pendiente",
        observaciones=observaciones,
        clave_operacion=clave_operacion,
    )
    db.add(deuda)
    db.flush()

    productos = mesa.get("productos", [])

    if productos:
        if descontar_inventario is None:
            raise HTTPException(status_code=500, detail="No se configuró el descuento de inventario")

        descontar_inventario(db, productos, id_usuario, f"Deuda POS {deuda.id_deuda}")

        for item in productos:
            db.add(
                DetalleDeuda(
                    id_deuda=deuda.id_deuda,
                    id_producto=item["id_producto"],
                    id_presentacion=item["id_presentacion"],
                    factor_conversion=item["cantidad_base"],
                    cantidad=item["cantidad"],
                    precio_unitario=a_decimal(item["precio_unitario"]),
                )
            )

    guardar_conceptos(db, mesa, id_deuda=deuda.id_deuda)

    for id_caja, monto in cajas_financiadas:
        if monto <= 0:
            continue

        dinero.transferir_entre_cajas(
            db,
            id_caja_origen=CAJA_PRINCIPAL,
            id_caja_destino=id_caja,
            monto=monto,
            tipo="transferencia_deuda",
            naturaleza="contable",
            id_usuario=id_usuario,
            referencia_tipo="deuda",
            referencia_id=deuda.id_deuda,
            concepto=f"Financiación interna de la deuda {deuda.id_deuda}",
            clave_operacion=f"deuda:{clave_operacion}:caja:{id_caja}",
        )

    db.flush()

    return ResultadoDeuda(deuda=deuda, totales=totales)


@dataclass
class ResultadoAbono:
    deuda: Deuda
    monto_aplicado: Decimal
    total_recibido: Decimal
    vueltas: Decimal
    saldo_anterior: Decimal


def registrar_abono(
    db: Session,
    *,
    id_deuda: int,
    pagos: List[PagoRecibido],
    id_usuario: int,
    observaciones: Optional[str] = None,
    clave_operacion: Optional[str] = None,
) -> ResultadoAbono:
    """
    Registra un abono a una deuda.

    - Recibe lo que entrega la persona. Se aplica como máximo el saldo
      pendiente; el excedente son vueltas (regla F1, no se guardan si
      salen del mismo método).
    - Todo el abono ingresa a Principal. No se repiten las
      transferencias de Recargas y Chance.
    - Reduce deudas.saldo; deudas.total nunca cambia.
    """
    if not pagos:
        raise HTTPException(status_code=400, detail="Debe registrar al menos un pago")

    deuda = (
        db.query(Deuda)
        .filter(Deuda.id_deuda == id_deuda)
        .with_for_update()
        .first()
    )

    if not deuda:
        raise HTTPException(status_code=404, detail="Deuda no encontrada")

    saldo_anterior = a_decimal(deuda.saldo)

    if saldo_anterior <= 0:
        raise HTTPException(status_code=400, detail="La deuda ya está pagada")

    total_entregado = sum((a_decimal(p.monto) for p in pagos), Decimal("0.00"))

    if total_entregado <= 0:
        raise HTTPException(status_code=400, detail="Los pagos deben ser mayores que cero")

    monto_aplicado = min(total_entregado, saldo_anterior)

    # Regla F1 con el valor que realmente se aplica a la deuda.
    resultado_pagos = calcular_pagos(db, pagos, monto_aplicado)

    dinero.bloquear_cajas(db, [CAJA_PRINCIPAL])

    validar_efectivo_para_vueltas(db, resultado_pagos.salida_efectivo)

    registrar_pagos(
        db,
        resultado_pagos,
        id_usuario=id_usuario,
        id_deuda=deuda.id_deuda,
        observaciones=observaciones,
    )

    dinero.acreditar_caja(
        db,
        id_caja=CAJA_PRINCIPAL,
        monto=monto_aplicado,
        tipo="abono_deuda",
        id_usuario=id_usuario,
        referencia_tipo="deuda",
        referencia_id=deuda.id_deuda,
        concepto=f"Abono a la deuda {deuda.id_deuda}",
        observaciones=observaciones,
        clave_operacion=f"abono:{clave_operacion}" if clave_operacion else None,
    )

    nuevo_saldo = saldo_anterior - monto_aplicado
    deuda.saldo = nuevo_saldo
    deuda.estado = "pagada" if nuevo_saldo == 0 else "parcial"

    db.flush()

    return ResultadoAbono(
        deuda=deuda,
        monto_aplicado=monto_aplicado,
        total_recibido=resultado_pagos.total_recibido,
        vueltas=resultado_pagos.vueltas,
        saldo_anterior=saldo_anterior,
    )
