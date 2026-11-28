"""
Terceros de Recargas y Chance y pagos a terceros (REGLAS.md §10).

    - Un tercero es un proveedor con id_caja_tercero (Recargas o Chance).
      No necesita productos ni compras. Un único tercero activo por caja
      (lo garantiza la base de datos).
    - Pago a tercero: salida de la caja del tercero en libro_mayor
      (tipo 'pago_tercero', destino el proveedor). Sin método de pago.
      Se rechaza si supera el saldo de la caja. No modifica Redis.
    - Generado = recargas o chance cobrados (ventas y deudas) según
      conceptos_cobro de la caja. Pagado = pagos a terceros de la caja
      (descontando reversiones). Pendiente = generado - pagado
      (informativo: el importe de cada pago lo define la plataforma del
      tercero y el sistema no lo impone).

Transacciones: solo flush(); el router hace commit.
"""
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, aliased

from app.core.tiempo import rango_utc_de_dias_negocio
from app.models.cajas import Caja
from app.models.conceptos_cobro import ConceptoCobro
from app.models.libro_mayor import LibroMayor
from app.models.proveedores import Proveedor
from app.services import dinero_service as dinero
from app.services.dinero_service import CAJA_CHANCE, CAJA_RECARGAS, a_decimal

CAJAS_CON_TERCERO = (CAJA_RECARGAS, CAJA_CHANCE)

TIPO_CONCEPTO_POR_CAJA = {
    CAJA_RECARGAS: "recarga",
    CAJA_CHANCE: "chance",
}


# ============================================================
# VALIDACIONES DE TERCEROS
# ============================================================

def validar_caja_tercero(id_caja: Optional[int]) -> None:
    if id_caja is None:
        return

    if id_caja not in CAJAS_CON_TERCERO:
        raise HTTPException(
            status_code=400,
            detail="Un tercero solo puede asociarse a la caja de Recargas o de Chance",
        )


def validar_asignacion_tercero(proveedor_nombre: str, id_caja: Optional[int]) -> None:
    """El proveedor especial YO no puede ser tercero."""
    validar_caja_tercero(id_caja)

    if id_caja is not None and (proveedor_nombre or "").strip().upper() == "YO":
        raise HTTPException(
            status_code=400,
            detail="El proveedor YO no puede asociarse como tercero",
        )


def obtener_tercero_activo(db: Session, id_caja: int) -> Optional[Proveedor]:
    return (
        db.query(Proveedor)
        .filter(
            Proveedor.id_caja_tercero == id_caja,
            Proveedor.activo.is_(True),
        )
        .first()
    )


def obtener_tercero(db: Session, id_proveedor: int) -> Proveedor:
    proveedor = db.get(Proveedor, id_proveedor)

    if not proveedor:
        raise HTTPException(status_code=404, detail="Tercero no encontrado")

    if proveedor.id_caja_tercero is None:
        raise HTTPException(
            status_code=400,
            detail="El proveedor indicado no es un tercero de Recargas o Chance",
        )

    return proveedor


# ============================================================
# PAGO A TERCERO
# ============================================================

def registrar_pago_tercero(
    db: Session,
    *,
    id_proveedor: int,
    monto,
    id_usuario: int,
    observaciones: Optional[str] = None,
    clave_operacion: Optional[str] = None,
) -> LibroMayor:
    """
    Descuenta el importe de la caja del tercero y lo registra en el
    libro mayor. Se permite pagar a un tercero inactivo para saldar lo
    que se le debía.
    """
    tercero = obtener_tercero(db, id_proveedor)

    return dinero.debitar_caja(
        db,
        id_caja=tercero.id_caja_tercero,
        monto=monto,
        tipo="pago_tercero",
        id_usuario=id_usuario,
        destino_tipo="proveedor",
        destino_id=tercero.id_proveedor,
        referencia_tipo="proveedor",
        referencia_id=tercero.id_proveedor,
        concepto=f"Pago a tercero: {tercero.nombre}",
        observaciones=observaciones,
        clave_operacion=f"pago_tercero:{clave_operacion}" if clave_operacion else None,
    )


# ============================================================
# CONSULTAS
# ============================================================

def _filtro_fechas(consulta, columna, desde: Optional[date], hasta: Optional[date]):
    if desde is None and hasta is None:
        return consulta

    inicio, fin = rango_utc_de_dias_negocio(desde or date(2000, 1, 1), hasta or date(2100, 1, 1))
    return consulta.filter(columna >= inicio, columna < fin)


def _consulta_pagos_vigentes(db: Session):
    """Pagos a terceros activos que no han sido revertidos."""
    reversion = aliased(LibroMayor)

    return (
        db.query(LibroMayor)
        .outerjoin(reversion, reversion.id_movimiento_revertido == LibroMayor.id_movimiento)
        .filter(
            LibroMayor.tipo_movimiento == "pago_tercero",
            LibroMayor.estado == "activo",
            reversion.id_movimiento.is_(None),
        )
    )


def total_generado(db: Session, id_caja: int, desde: Optional[date] = None, hasta: Optional[date] = None) -> Decimal:
    consulta = db.query(func.coalesce(func.sum(ConceptoCobro.valor), 0)).filter(
        ConceptoCobro.id_caja == id_caja,
        ConceptoCobro.tipo == TIPO_CONCEPTO_POR_CAJA[id_caja],
    )
    consulta = _filtro_fechas(consulta, ConceptoCobro.fecha, desde, hasta)
    return a_decimal(consulta.scalar())


def total_pagado(
    db: Session,
    id_caja: int,
    desde: Optional[date] = None,
    hasta: Optional[date] = None,
    id_proveedor: Optional[int] = None,
) -> Decimal:
    consulta = _consulta_pagos_vigentes(db).filter(
        LibroMayor.origen_tipo == "caja",
        LibroMayor.origen_id == id_caja,
    )

    if id_proveedor is not None:
        consulta = consulta.filter(LibroMayor.destino_id == id_proveedor)

    consulta = _filtro_fechas(consulta, LibroMayor.fecha, desde, hasta)

    total = consulta.with_entities(func.coalesce(func.sum(LibroMayor.monto), 0)).scalar()
    return a_decimal(total)


@dataclass
class ResumenCajaTercero:
    id_caja: int
    caja: str
    saldo_caja: Decimal
    tercero: Optional[Proveedor]
    generado: Decimal
    pagado: Decimal

    @property
    def pendiente(self) -> Decimal:
        return self.generado - self.pagado


def resumen_terceros(db: Session, desde: Optional[date] = None, hasta: Optional[date] = None) -> List[ResumenCajaTercero]:
    resumen = []

    for id_caja in CAJAS_CON_TERCERO:
        caja = db.get(Caja, id_caja)

        resumen.append(
            ResumenCajaTercero(
                id_caja=id_caja,
                caja=caja.nombre if caja else str(id_caja),
                saldo_caja=a_decimal(caja.saldo_actual if caja else 0),
                tercero=obtener_tercero_activo(db, id_caja),
                generado=total_generado(db, id_caja, desde, hasta),
                pagado=total_pagado(db, id_caja, desde, hasta),
            )
        )

    return resumen


def listar_pagos(
    db: Session,
    *,
    id_caja: Optional[int] = None,
    id_proveedor: Optional[int] = None,
    desde: Optional[date] = None,
    hasta: Optional[date] = None,
) -> List[LibroMayor]:
    consulta = _consulta_pagos_vigentes(db)

    if id_caja is not None:
        validar_caja_tercero(id_caja)
        consulta = consulta.filter(LibroMayor.origen_id == id_caja)

    if id_proveedor is not None:
        consulta = consulta.filter(LibroMayor.destino_id == id_proveedor)

    consulta = _filtro_fechas(consulta, LibroMayor.fecha, desde, hasta)

    return consulta.order_by(LibroMayor.fecha.desc(), LibroMayor.id_movimiento.desc()).all()
