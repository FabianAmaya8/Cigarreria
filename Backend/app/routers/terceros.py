"""
Terceros de Recargas y Chance: resumen y pagos (REGLAS.md §10).

Los terceros se registran y editan en /api/proveedores con el campo
id_caja_tercero. Este router gestiona los pagos y las consultas.
Acceso: administrador y vendedor.
"""
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.permissions import require_staff
from app.database import get_db
from app.models.proveedores import Proveedor
from app.models.usuarios import Usuario
from app.schemas.terceros import (
    PagoTerceroCreate,
    PagoTerceroResponse,
    ResumenTercerosResponse,
    ResumenTerceroCajaResponse,
    TerceroResumen,
)
from app.services import terceros_service
from app.utils.registrar_logs import registrar_log


router = APIRouter(
    prefix="/api/terceros",
    tags=["Terceros"],
)


def _validar_rango(desde: Optional[date], hasta: Optional[date]) -> None:
    if desde and hasta and desde > hasta:
        raise HTTPException(
            status_code=400,
            detail="La fecha inicial no puede ser posterior a la fecha final",
        )


def _serializar_pago(db: Session, movimiento) -> PagoTerceroResponse:
    tercero = db.get(Proveedor, movimiento.destino_id) if movimiento.destino_id else None

    return PagoTerceroResponse(
        id_movimiento=movimiento.id_movimiento,
        fecha=movimiento.fecha,
        id_caja=movimiento.origen_id,
        id_proveedor=movimiento.destino_id,
        tercero=tercero.nombre if tercero else None,
        monto=movimiento.monto,
        id_usuario=movimiento.id_usuario,
        usuario_nombre=movimiento.usuario.nombre if movimiento.usuario else None,
        imgUsuario=movimiento.usuario.imagen if movimiento.usuario else None,
        observaciones=movimiento.observaciones,
    )


# =========================================================
# RESUMEN: GENERADO, PAGADO Y PENDIENTE
# =========================================================

@router.get(
    "/resumen",
    response_model=ResumenTercerosResponse,
)
def resumen_terceros(
    desde: Optional[date] = Query(None, description="Día comercial inicial (YYYY-MM-DD)"),
    hasta: Optional[date] = Query(None, description="Día comercial final (YYYY-MM-DD)"),
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    _validar_rango(desde, hasta)

    cajas = []

    for item in terceros_service.resumen_terceros(db, desde, hasta):
        cajas.append(
            ResumenTerceroCajaResponse(
                id_caja=item.id_caja,
                caja=item.caja,
                saldo_caja=item.saldo_caja,
                tercero_activo=(
                    TerceroResumen(id_proveedor=item.tercero.id_proveedor, nombre=item.tercero.nombre)
                    if item.tercero
                    else None
                ),
                generado=item.generado,
                pagado=item.pagado,
                pendiente=item.pendiente,
            )
        )

    return ResumenTercerosResponse(
        desde=desde.isoformat() if desde else None,
        hasta=hasta.isoformat() if hasta else None,
        cajas=cajas,
    )


# =========================================================
# HISTORIAL DE PAGOS
# =========================================================

@router.get(
    "/pagos",
    response_model=List[PagoTerceroResponse],
)
def listar_pagos_terceros(
    id_caja: Optional[int] = Query(None),
    id_proveedor: Optional[int] = Query(None),
    desde: Optional[date] = Query(None),
    hasta: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    _validar_rango(desde, hasta)

    pagos = terceros_service.listar_pagos(
        db,
        id_caja=id_caja,
        id_proveedor=id_proveedor,
        desde=desde,
        hasta=hasta,
    )

    return [_serializar_pago(db, pago) for pago in pagos]


# =========================================================
# REGISTRAR PAGO A TERCERO
# =========================================================

@router.post(
    "/pagos",
    response_model=PagoTerceroResponse,
)
def registrar_pago_tercero(
    data: PagoTerceroCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    try:
        movimiento = terceros_service.registrar_pago_tercero(
            db,
            id_proveedor=data.id_proveedor,
            monto=data.monto,
            id_usuario=user.id_usuario,
            observaciones=data.observaciones,
            clave_operacion=data.clave_operacion,
        )

        registrar_log(
            db,
            user.id_usuario,
            "Pago a tercero",
            f"Pago de ${movimiento.monto} al tercero {movimiento.destino_id} "
            f"desde la caja {movimiento.origen_id}",
            tabla="libro_mayor",
            commit=False,
        )

        db.commit()
        db.refresh(movimiento)

        return _serializar_pago(db, movimiento)

    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="El pago ya fue registrado anteriormente")

    except Exception:
        db.rollback()
        raise
