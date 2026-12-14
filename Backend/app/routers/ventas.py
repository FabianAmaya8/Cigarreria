"""
Historial de ventas (B1.6, decisión C4): solo consulta.
Las ventas se registran al cerrar una mesa del POS; las deudas tienen su propio módulo.
"""
from collections import defaultdict
from datetime import date
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, aliased, joinedload

from app.core.tiempo import rango_utc_de_dias_negocio
from app.database import get_db
from app.models.conceptos_cobro import ConceptoCobro
from app.models.detalle_venta import DetalleVenta
from app.models.pagos_venta import PagoVenta
from app.models.presentaciones_producto import PresentacionProducto
from app.models.productos import Producto
from app.models.usuarios import Usuario
from app.models.ventas import Venta
from app.schemas.ventas import VentaDetalleResponse, VentasListaResponse

router = APIRouter(prefix="/api/ventas", tags=["Ventas"])

ESTADOS_VENTA = {"pendiente", "pagada", "cancelada", "fiada"}


def _decimal_a_float(valor) -> float:
    return float(valor or Decimal("0"))


@router.get("/", response_model=VentasListaResponse)
def listar_ventas(
    desde: Optional[date] = Query(None, description="Día del negocio inicial (incluido)"),
    hasta: Optional[date] = Query(None, description="Día del negocio final (incluido)"),
    id_usuario: Optional[int] = Query(None, description="Usuario que registró la venta"),
    estado: Optional[str] = None,
    buscar: Optional[str] = Query(None, max_length=100, description="Número de venta o nombre de producto"),
    pagina: int = Query(1, ge=1),
    limite: int = Query(25, ge=1, le=200),
    incluir_detalle: bool = Query(
        False,
        description="Incluye en cada venta el mismo detalle de GET /api/ventas/{id} "
        "(líneas, conceptos y pagos), para consultar y reimprimir recibos sin conexión",
    ),
    db: Session = Depends(get_db),
):
    if estado and estado not in ESTADOS_VENTA:
        raise HTTPException(status_code=400, detail="Estado de venta no válido")
    if desde and hasta and desde > hasta:
        raise HTTPException(status_code=400, detail="La fecha inicial no puede ser mayor que la final")

    consulta = db.query(Venta)
    if desde or hasta:
        inicio, fin = rango_utc_de_dias_negocio(desde or hasta, hasta or desde)
        consulta = consulta.filter(Venta.fecha_venta >= inicio, Venta.fecha_venta < fin)
    if id_usuario:
        consulta = consulta.filter(Venta.id_usuario == id_usuario)
    if estado:
        consulta = consulta.filter(Venta.estado == estado)
    if buscar and buscar.strip():
        texto = buscar.strip()
        if texto.isdigit():
            consulta = consulta.filter(Venta.id_venta == int(texto))
        else:
            escapado = texto.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            con_producto = (
                db.query(DetalleVenta.id_venta)
                .join(Producto, Producto.id_producto == DetalleVenta.id_producto)
                .filter(Producto.nombre.like(f"%{escapado}%", escape="\\"))
            )
            consulta = consulta.filter(Venta.id_venta.in_(con_producto))

    total = consulta.order_by(None).count()
    suma_total = consulta.order_by(None).with_entities(func.coalesce(func.sum(Venta.total), 0)).scalar()

    ventas = (
        consulta
        .order_by(Venta.fecha_venta.desc(), Venta.id_venta.desc())
        .offset((pagina - 1) * limite)
        .limit(limite)
        .all()
    )
    ids = [venta.id_venta for venta in ventas]

    usuarios = {}
    unidades = defaultdict(int)
    conceptos = defaultdict(set)
    pagos = defaultdict(lambda: defaultdict(Decimal))
    vueltas = defaultdict(Decimal)
    imagenes = defaultdict(list)

    if ids:
        ids_usuario = {venta.id_usuario for venta in ventas if venta.id_usuario}
        if ids_usuario:
            usuarios = {
                id_usuario: (nombre, imagen)
                for id_usuario, nombre, imagen in db.query(Usuario.id_usuario, Usuario.nombre, Usuario.imagen)
                .filter(Usuario.id_usuario.in_(ids_usuario))
                .all()
            }
        for id_venta, cantidad in (
            db.query(DetalleVenta.id_venta, func.sum(DetalleVenta.cantidad))
            .filter(DetalleVenta.id_venta.in_(ids))
            .group_by(DetalleVenta.id_venta)
            .all()
        ):
            unidades[id_venta] = int(cantidad or 0)
        # Miniaturas de lo vendido: imagen de la presentación o, si no tiene,
        # la de la presentación base del producto. Hasta 3 distintas por venta.
        PresentacionBase = aliased(PresentacionProducto)
        for id_venta, imagen in (
            db.query(
                DetalleVenta.id_venta,
                func.coalesce(PresentacionProducto.imagen, PresentacionBase.imagen),
            )
            .outerjoin(PresentacionProducto, PresentacionProducto.id_presentacion == DetalleVenta.id_presentacion)
            .outerjoin(PresentacionBase, PresentacionBase.id_producto_base == DetalleVenta.id_producto)
            .filter(DetalleVenta.id_venta.in_(ids))
            .order_by(DetalleVenta.id_venta, DetalleVenta.id_detalle_venta)
            .all()
        ):
            if imagen and imagen not in imagenes[id_venta] and len(imagenes[id_venta]) < 3:
                imagenes[id_venta].append(imagen)
        for id_venta, tipo in db.query(ConceptoCobro.id_venta, ConceptoCobro.tipo).filter(ConceptoCobro.id_venta.in_(ids)).all():
            conceptos[id_venta].add(tipo)
        for pago in db.query(PagoVenta).options(joinedload(PagoVenta.metodo)).filter(PagoVenta.id_venta.in_(ids)).all():
            if pago.tipo == "vuelto":
                vueltas[pago.id_venta] += pago.monto or 0
            else:
                nombre = pago.metodo.nombre if pago.metodo else "Sin método"
                pagos[pago.id_venta][nombre] += pago.monto or 0

    detalles = {}
    if incluir_detalle and ids:
        # Una sola consulta con las relaciones del detalle (sin N+1).
        for venta_completa in _consulta_detalle(db).filter(Venta.id_venta.in_(ids)).all():
            nombre = usuarios.get(venta_completa.id_usuario, (None, None))[0]
            detalles[venta_completa.id_venta] = _serializar_detalle(venta_completa, nombre)

    items = [
        {
            "id_venta": venta.id_venta,
            "fecha": venta.fecha_venta,
            "total": _decimal_a_float(venta.total),
            "estado": venta.estado,
            "id_usuario": venta.id_usuario,
            "usuario": usuarios.get(venta.id_usuario, (None, None))[0],
            "imgUsuario": usuarios.get(venta.id_usuario, (None, None))[1],
            "unidades": unidades[venta.id_venta],
            "imagenes": imagenes[venta.id_venta],
            "conceptos": sorted(conceptos[venta.id_venta]),
            "pagos": [
                {"metodo": metodo, "monto": _decimal_a_float(monto)}
                for metodo, monto in pagos[venta.id_venta].items()
            ],
            "vueltas": _decimal_a_float(vueltas[venta.id_venta]),
            "detalle": detalles.get(venta.id_venta),
        }
        for venta in ventas
    ]

    return {
        "total": total,
        "pagina": pagina,
        "limite": limite,
        "suma_total": _decimal_a_float(suma_total),
        "items": items,
    }


def _consulta_detalle(db: Session):
    """Ventas con todo lo necesario para el detalle y el recibo."""
    return db.query(Venta).options(
        joinedload(Venta.detalles).joinedload(DetalleVenta.producto),
        joinedload(Venta.detalles).joinedload(DetalleVenta.presentacion),
        joinedload(Venta.conceptos).joinedload(ConceptoCobro.caja),
        joinedload(Venta.pagos).joinedload(PagoVenta.metodo),
    )


@router.get("/{id_venta}", response_model=VentaDetalleResponse)
def obtener_venta(id_venta: int, db: Session = Depends(get_db)):
    venta = _consulta_detalle(db).filter(Venta.id_venta == id_venta).first()
    if not venta:
        raise HTTPException(status_code=404, detail="Venta no encontrada")

    usuario = db.query(Usuario.nombre).filter(Usuario.id_usuario == venta.id_usuario).scalar() if venta.id_usuario else None
    return _serializar_detalle(venta, usuario)


def _serializar_detalle(venta: Venta, usuario: Optional[str]) -> dict:
    """Detalle de una venta (mismo formato en GET /{id} y en la lista con incluir_detalle)."""
    pagos = sorted(venta.pagos, key=lambda p: (p.fecha or venta.fecha_venta, p.id_pago))

    return {
        "id_venta": venta.id_venta,
        "fecha": venta.fecha_venta,
        "total": _decimal_a_float(venta.total),
        "estado": venta.estado,
        "observaciones": venta.observaciones,
        "id_usuario": venta.id_usuario,
        "usuario": usuario,
        "detalles": [
            {
                "id_detalle_venta": detalle.id_detalle_venta,
                "id_producto": detalle.id_producto,
                "producto": detalle.producto.nombre if detalle.producto else None,
                "id_presentacion": detalle.id_presentacion,
                "presentacion": detalle.presentacion.nombre if detalle.presentacion else None,
                "imagen": detalle.presentacion.imagen if detalle.presentacion else None,
                "cantidad": detalle.cantidad,
                "factor_conversion": detalle.factor_conversion or 1,
                "cantidad_base": detalle.cantidad_base,
                "precio_unitario": _decimal_a_float(detalle.precio_unitario),
                "subtotal": _decimal_a_float(detalle.subtotal),
            }
            for detalle in sorted(venta.detalles, key=lambda d: d.id_detalle_venta)
        ],
        "conceptos": [
            {
                "id_concepto": concepto.id_concepto,
                "tipo": concepto.tipo,
                "descripcion": concepto.descripcion,
                "valor": _decimal_a_float(concepto.valor),
                "caja": concepto.caja.nombre if concepto.caja else None,
            }
            for concepto in sorted(venta.conceptos, key=lambda c: c.id_concepto)
        ],
        "pagos": [
            {
                "id_pago": pago.id_pago,
                "tipo": pago.tipo,
                "metodo": pago.metodo.nombre if pago.metodo else None,
                "monto": _decimal_a_float(pago.monto),
                "fecha": pago.fecha,
                "observaciones": pago.observaciones,
            }
            for pago in pagos
        ],
        "total_pagado": _decimal_a_float(sum((p.monto or 0) for p in pagos if p.tipo != "vuelto")),
        # Vueltas guardadas en la venta (también las de efectivo con efectivo).
        "vueltas": _decimal_a_float(venta.vueltas),
        # Lo que entregó el cliente: total + vueltas.
        "total_recibido": _decimal_a_float((venta.total or 0) + (venta.vueltas or 0)),
    }
