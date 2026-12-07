
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload
from typing import List, Literal

from app.database import get_db
from app.core.security import get_current_user
from app.core.tiempo import ahora_utc
from app.utils.registrar_logs import registrar_log

from app.models.deudas import Deuda, EstadoDeuda
from app.models.usuarios import Usuario
from app.models.pagos_venta import PagoVenta
from app.models.detalle_deuda import DetalleDeuda

from app.services import cobros_service
from app.services.pagos_service import PagoRecibido

from app.schemas.deudas import (
    DeudaResponseWithUser,
    DeudaDetalleResponse,
    DetalleDeudaResponse,
    ProductoResponse,
    PresentacionDeudaResponse,
    ConceptoDeudaResponse,
    AbonoDeudaResponse,
    PagoDeudaCreate,
    PagoDeudaResponse
)

router = APIRouter(
    prefix="/api/deudas",
    tags=["Deudas"]
)

ROLES_AUTORIZADOS = [1, 2]

# Filtro de los listados: abiertas (pendientes y abonadas, por defecto),
# pagadas (historial) o todas.
ESTADOS_POR_FILTRO = {
    "abiertas": [EstadoDeuda.pendiente, EstadoDeuda.parcial],
    "pagadas": [EstadoDeuda.pagada],
    "todas": [EstadoDeuda.pendiente, EstadoDeuda.parcial, EstadoDeuda.pagada],
}
FiltroEstadoDeuda = Literal["abiertas", "pagadas", "todas"]


# ==========================================================
# FUNCIONES AUXILIARES
# ==========================================================

def obtener_estado_deuda(estado):
    if isinstance(estado, EstadoDeuda):
        return estado.value

    return str(estado)


def validar_acceso_usuario(
    id_usuario: int,
    current_user: Usuario
):
    if (
        id_usuario != current_user.id_usuario
        and current_user.rol not in ROLES_AUTORIZADOS
    ):
        raise HTTPException(
            status_code=403,
            detail="No autorizado para consultar estas deudas"
        )


def construir_respuesta_deuda(deuda: Deuda):
    return DeudaResponseWithUser(
        id_deuda=deuda.id_deuda,
        id_usuario=deuda.id_usuario,
        usuario_nombre=deuda.usuario.nombre,
        usuario_usuario=deuda.usuario.usuario,
        fecha=deuda.fecha,
        total=deuda.total,
        saldo=deuda.saldo,
        estado=obtener_estado_deuda(deuda.estado),
        observaciones=deuda.observaciones
    )


# ==========================================================
# LISTAR DEUDAS PENDIENTES
# ==========================================================

@router.get("/", response_model=List[DeudaResponseWithUser])
def listar_deudas(
    estado: FiltroEstadoDeuda = Query("abiertas", description="abiertas, pagadas o todas"),
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    consulta = (
        db.query(Deuda)
        .options(
            joinedload(Deuda.usuario)
        )
        .filter(
            Deuda.estado.in_(ESTADOS_POR_FILTRO[estado])
        )
    )

    # Los administradores y vendedores pueden consultar todas.
    # Los demás usuarios únicamente pueden consultar las propias.
    if current_user.rol not in ROLES_AUTORIZADOS:
        consulta = consulta.filter(
            Deuda.id_usuario == current_user.id_usuario
        )

    deudas = consulta.order_by(
        Deuda.fecha.desc()
    ).all()

    return [
        construir_respuesta_deuda(deuda)
        for deuda in deudas
    ]


# ==========================================================
# LISTAR DEUDAS DE UN USUARIO
# ==========================================================

@router.get(
    "/usuario/{id_usuario}",
    response_model=List[DeudaResponseWithUser]
)
def obtener_deudas_usuario(
    id_usuario: int,
    estado: FiltroEstadoDeuda = Query("abiertas", description="abiertas, pagadas o todas"),
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    validar_acceso_usuario(
        id_usuario=id_usuario,
        current_user=current_user
    )

    deudas = (
        db.query(Deuda)
        .options(
            joinedload(Deuda.usuario)
        )
        .filter(
            Deuda.id_usuario == id_usuario,
            Deuda.estado.in_(ESTADOS_POR_FILTRO[estado])
        )
        .order_by(Deuda.fecha.desc())
        .all()
    )

    return [
        construir_respuesta_deuda(deuda)
        for deuda in deudas
    ]


# ==========================================================
# CONSULTAR DEUDA CON SUS DETALLES
# ==========================================================

@router.get(
    "/{id_deuda}/detalles",
    response_model=DeudaDetalleResponse
)
def obtener_detalles_deuda(
    id_deuda: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    deuda = (
        db.query(Deuda)
        .options(
            joinedload(Deuda.usuario),
            selectinload(Deuda.detalles).joinedload(
                DetalleDeuda.producto
            ),
            selectinload(Deuda.detalles).joinedload(
                DetalleDeuda.presentacion
            )
        )
        .filter(
            Deuda.id_deuda == id_deuda
        )
        .first()
    )

    if not deuda:
        raise HTTPException(
            status_code=404,
            detail="Deuda no encontrada"
        )

    validar_acceso_usuario(
        id_usuario=deuda.id_usuario,
        current_user=current_user
    )

    detalles_respuesta = []

    for detalle in deuda.detalles:
        if not detalle.producto:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"El producto asociado al detalle "
                    f"{detalle.id_detalle_deuda} no existe"
                )
            )

        presentacion_respuesta = None

        if detalle.presentacion:
            presentacion_respuesta = PresentacionDeudaResponse(
                id_presentacion=detalle.presentacion.id_presentacion,
                nombre=detalle.presentacion.nombre,
                cantidad_base=detalle.presentacion.cantidad_base,
                codigo_barras=detalle.presentacion.codigo_barras,
                imagen=detalle.presentacion.imagen
            )

        detalles_respuesta.append(
            DetalleDeudaResponse(
                id_detalle_deuda=detalle.id_detalle_deuda,
                id_producto=detalle.id_producto,
                id_presentacion=detalle.id_presentacion,
                cantidad=detalle.cantidad,
                factor_conversion=detalle.factor_conversion,
                cantidad_base=detalle.cantidad_base,
                precio_unitario=detalle.precio_unitario,
                subtotal=detalle.subtotal,
                producto=ProductoResponse(
                    id_producto=detalle.producto.id_producto,
                    nombre=detalle.producto.nombre,
                    descripcion=detalle.producto.descripcion
                ),
                presentacion=presentacion_respuesta
            )
        )

    conceptos_respuesta = [
        ConceptoDeudaResponse(
            id_concepto=concepto.id_concepto,
            tipo=concepto.tipo,
            descripcion=concepto.descripcion,
            valor=concepto.valor
        )
        for concepto in sorted(deuda.conceptos, key=lambda c: c.id_concepto)
    ]

    abonos = (
        db.query(PagoVenta)
        .options(
            joinedload(PagoVenta.metodo),
            joinedload(PagoVenta.usuario)
        )
        .filter(PagoVenta.id_deuda == deuda.id_deuda)
        .order_by(PagoVenta.fecha.asc(), PagoVenta.id_pago.asc())
        .all()
    )

    abonos_respuesta = [
        AbonoDeudaResponse(
            id_pago=pago.id_pago,
            fecha=pago.fecha,
            id_metodo=pago.id_metodo,
            metodo=pago.metodo.nombre if pago.metodo else "",
            tipo=pago.tipo,
            monto=pago.monto,
            id_usuario=pago.id_usuario,
            usuario_nombre=pago.usuario.nombre if pago.usuario else None,
            observaciones=pago.observaciones
        )
        for pago in abonos
    ]

    return DeudaDetalleResponse(
        id_deuda=deuda.id_deuda,
        id_usuario=deuda.id_usuario,
        usuario_nombre=deuda.usuario.nombre,
        usuario_usuario=deuda.usuario.usuario,
        fecha=deuda.fecha,
        total=deuda.total,
        saldo=deuda.saldo,
        estado=obtener_estado_deuda(deuda.estado),
        observaciones=deuda.observaciones,
        detalles=detalles_respuesta,
        conceptos=conceptos_respuesta,
        abonos=abonos_respuesta
    )


# ==========================================================
# REGISTRAR PAGO DE DEUDA
# ==========================================================

@router.post(
    "/{id_deuda}/pagar",
    response_model=PagoDeudaResponse
)
def pagar_deuda(
    id_deuda: int,
    data: PagoDeudaCreate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    """
    Registra un abono (REGLAS.md §9).

    Se recibe lo que entrega la persona; se aplica como máximo el saldo
    pendiente y el excedente se devuelve como vueltas (regla F1). Todo
    el abono ingresa a Principal; el total original no cambia.
    """
    # Solo administradores y vendedores pueden registrar pagos.
    if current_user.rol not in ROLES_AUTORIZADOS:
        raise HTTPException(
            status_code=403,
            detail="No autorizado para registrar pagos de deudas"
        )

    pagos = [
        PagoRecibido(id_metodo=pago.id_metodo, monto=pago.monto)
        for pago in data.pagos
    ]

    try:
        resultado = cobros_service.registrar_abono(
            db,
            id_deuda=id_deuda,
            pagos=pagos,
            id_usuario=current_user.id_usuario,
            observaciones=data.observaciones,
            clave_operacion=data.clave_operacion
        )

        deuda = resultado.deuda

        descripcion = (
            f"El usuario {current_user.nombre} "
            f"registró un abono de ${resultado.monto_aplicado} "
            f"a la deuda ID {deuda.id_deuda}. "
            f"Saldo restante: ${deuda.saldo}. "
            f"Recibido: ${resultado.total_recibido}. "
            f"Vueltas: ${resultado.vueltas}."
        )

        if data.observaciones:
            descripcion += f" Observaciones: {data.observaciones}"

        registrar_log(
            db=db,
            id_usuario=current_user.id_usuario,
            accion="Pago de deuda",
            descripcion=descripcion,
            tabla="deudas",
            commit=False
        )

        # Un único commit: pagos, libro mayor, caja, deuda y log.
        db.commit()

        return PagoDeudaResponse(
            id_deuda=deuda.id_deuda,
            monto_pagado=resultado.monto_aplicado,
            total_recibido=resultado.total_recibido,
            saldo_restante=deuda.saldo,
            estado=obtener_estado_deuda(deuda.estado),
            fecha_pago=ahora_utc(),
            vueltas=resultado.vueltas
        )

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="El abono ya fue registrado anteriormente"
        )

    except Exception:
        db.rollback()
        raise
