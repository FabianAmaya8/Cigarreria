"""
Compras a proveedores (REGLAS.md §5 y §6).

    - Las compras se registran por presentación (con factor histórico).
      Crear la compra no mueve inventario; lo mueve la recepción.
    - Recepción, devoluciones, pagos y anulaciones usan
      services/compras_service.py (inventario por presentación y dinero
      a través del servicio central).
    - Los terceros de Recargas y Chance no pueden ser proveedores de una
      compra.
    - Los estados de recepción y de pago se calculan automáticamente.
"""
from datetime import datetime
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.conflictos import verificar_valores_anteriores
from app.core.dispositivos import fecha_dispositivo_utc, leer_cabeceras, registrar_dispositivo
from app.core.security import get_current_user
from app.core.tiempo import ahora_utc
from app.database import get_db
from app.models.almacenes import Almacen
from app.models.bolsillo import Bolsillo
from app.models.cajas import Caja
from app.models.compras import Compra
from app.models.compensaciones import Compensacion
from app.models.devoluciones_compra import DevolucionCompra
from app.models.detalle_compra import DetalleCompra
from app.models.detalle_devolucion_compra import DetalleDevolucionCompra
from app.models.libro_mayor import LibroMayor
from app.models.pagos_compra import PagoCompra
from app.models.presentaciones_producto import PresentacionProducto
from app.models.productos import Producto
from app.models.proveedores import Proveedor
from app.models.proveedores_productos import ProveedorProducto
from app.models.usuarios import Usuario
from app.schemas.proveedores import (
    AlertaCompraResponse,
    AnularPagoResponse,
    CompensacionCreate,
    CompensacionPendienteResponse,
    CompensacionResponse,
    CompraCreate,
    CompraPendientePagoResponse,
    CompraResponse,
    CompraUpdate,
    DevolucionCompraCreate,
    DevolucionCompraResponse,
    DetalleCompraResponse,
    HistorialPrecioResponse,
    LibroMayorResponse,
    PagoCompraCreate,
    PagoCompraResponse,
    RecepcionCompraCreate,
)
from app.services import compras_service
from app.services.compras_service import OrigenPago
from app.utils.registrar_logs import registrar_log
from app.utils.file_storage import eliminar_archivo, guardar_imagen, guardar_pdf

router = APIRouter(prefix="/api/compras", tags=["Compras"])

ALMACEN_POR_DEFECTO_ID = 2
UMBRAL_ALERTA_PRECIO = Decimal("1.2")


# ============================================================
# UTILIDADES
# ============================================================

def _d(valor) -> Decimal:
    if valor is None:
        return Decimal("0")
    return Decimal(str(valor))


def _obtener_proveedor_de_compra(db: Session, id_proveedor: int) -> Proveedor:
    proveedor = db.query(Proveedor).filter(Proveedor.id_proveedor == id_proveedor).first()

    if not proveedor:
        raise HTTPException(status_code=404, detail="Proveedor no encontrado")

    if proveedor.id_caja_tercero is not None:
        raise HTTPException(
            status_code=400,
            detail="Un tercero de Recargas o Chance no puede ser proveedor de una compra",
        )

    if not proveedor.activo and proveedor.nombre.upper() != "YO":
        raise HTTPException(status_code=400, detail="No se pueden usar proveedores inactivos")

    return proveedor


def _obtener_compra(db: Session, id_compra: int) -> Compra:
    compra = (
        db.query(Compra)
        .options(
            joinedload(Compra.proveedor),
            joinedload(Compra.detalles).joinedload(DetalleCompra.presentacion).joinedload(PresentacionProducto.producto),
            joinedload(Compra.pagos).joinedload(PagoCompra.origenes),
        )
        .filter(Compra.id_compra == id_compra)
        .first()
    )
    if not compra:
        raise HTTPException(status_code=404, detail="Compra no encontrada")
    return compra


def _saldo_pendiente(compra: Compra, total_pagado: Decimal) -> Decimal:
    saldo = _d(compra.total) - _d(total_pagado)
    return saldo if saldo > 0 else Decimal("0")


def _subtotal_recibido(detalle: DetalleCompra) -> Decimal:
    return _d(detalle.cantidad_recibida) * _d(detalle.precio_recibido or detalle.precio_pedido)


def _estado_recepcion_desde_detalles(detalles: List[DetalleCompra]) -> str:
    if not detalles:
        return "pendiente"
    if all(int(det.cantidad_recibida or 0) == 0 for det in detalles):
        return "pendiente"
    if all(int(det.cantidad_recibida or 0) >= int(det.cantidad_solicitada or 0) for det in detalles):
        return "completa"
    return "parcial"


def _serializar_detalle(detalle: DetalleCompra) -> DetalleCompraResponse:
    presentacion = detalle.presentacion
    factor = int(detalle.factor_conversion or 1)

    return DetalleCompraResponse(
        id_detalle_compra=detalle.id_detalle_compra,
        id_presentacion=detalle.id_presentacion,
        presentacion=None if not presentacion else {
            "id_presentacion": presentacion.id_presentacion,
            "id_producto": presentacion.id_producto,
            "nombre": f"{presentacion.producto.nombre} - {presentacion.nombre}" if presentacion.producto else presentacion.nombre,
            "cantidad_base": presentacion.cantidad_base,
            "codigo_barras": presentacion.codigo_barras,
            "imagen": presentacion.imagen,
        },
        cantidad_solicitada=detalle.cantidad_solicitada,
        cantidad_recibida=detalle.cantidad_recibida,
        factor_conversion=factor,
        cantidad_base_solicitada=int(detalle.cantidad_solicitada or 0) * factor,
        cantidad_base_recibida=int(detalle.cantidad_recibida or 0) * factor,
        precio_pedido=detalle.precio_pedido,
        precio_recibido=detalle.precio_recibido,
        estado=detalle.estado,
        subtotal_pedido=_d(detalle.cantidad_solicitada) * _d(detalle.precio_pedido),
        subtotal_recibido=_subtotal_recibido(detalle),
    )


def _serializar_compra(db: Session, compra: Compra) -> CompraResponse:
    total_pagado = compras_service.total_pagado(db, compra.id_compra)
    return CompraResponse(
        id_compra=compra.id_compra,
        proveedor=compra.proveedor,
        fecha_pedido=compra.fecha_pedido,
        fecha_recepcion=compra.fecha_recepcion,
        fecha_entrega=compra.fecha_entrega,
        numero_factura=compra.numero_factura,
        archivo_factura=compra.archivo_factura,
        estado_pedido=compra.estado_pedido,
        estado_recepcion=compra.estado_recepcion,
        estado_pago=compra.estado_pago,
        total=compra.total,
        total_pagado=total_pagado,
        saldo_pendiente=_saldo_pendiente(compra, total_pagado),
        observaciones=compra.observaciones,
        detalles=[_serializar_detalle(detalle) for detalle in compra.detalles],
    )


def _asegurar_relacion_proveedor_producto(db: Session, id_proveedor: int, id_producto: int) -> None:
    existe = (
        db.query(ProveedorProducto)
        .filter(
            ProveedorProducto.id_proveedor == id_proveedor,
            ProveedorProducto.id_producto == id_producto,
        )
        .first()
    )
    if not existe:
        db.add(ProveedorProducto(id_proveedor=id_proveedor, id_producto=id_producto))
        db.flush()


def _precio_base_promedio(db: Session, id_proveedor: int, id_producto: int, fecha_referencia: datetime) -> Decimal:
    """
    Precio histórico promedio por UNIDAD BASE (no mezcla presentaciones):
    precio de la presentación / factor de conversión.
    """
    precio = (
        db.query(
            func.avg(
                func.coalesce(DetalleCompra.precio_recibido, DetalleCompra.precio_pedido)
                / DetalleCompra.factor_conversion
            )
        )
        .join(Compra, Compra.id_compra == DetalleCompra.id_compra)
        .filter(
            Compra.id_proveedor == id_proveedor,
            DetalleCompra.id_producto == id_producto,
            Compra.fecha_pedido < fecha_referencia,
        )
        .scalar()
    )
    return _d(precio)


def _alerta_precio(db: Session, compra: Compra, detalle: DetalleCompra, precio: Decimal) -> Optional[AlertaCompraResponse]:
    precio_base = _precio_base_promedio(db, compra.id_proveedor, detalle.id_producto, compra.fecha_pedido)
    precio_unitario = precio / _d(detalle.factor_conversion or 1)

    if precio_base > 0 and precio_unitario > precio_base * UMBRAL_ALERTA_PRECIO:
        nombre = detalle.presentacion.producto.nombre if detalle.presentacion and detalle.presentacion.producto else detalle.id_producto
        return AlertaCompraResponse(
            tipo="aumento_precio",
            mensaje=f"El producto {nombre} superó en más del 20% su precio histórico por unidad",
            severidad="warning",
            id_compra=compra.id_compra,
            id_producto=detalle.id_producto,
            id_proveedor=compra.id_proveedor,
        )

    return None


# ============================================================
# CONSULTAS
# ============================================================

@router.get("/", response_model=List[CompraResponse])
def listar_compras(
    id_proveedor: Optional[int] = Query(None),
    estado_pago: Optional[str] = Query(None),
    estado_recepcion: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(Compra).options(
        joinedload(Compra.proveedor),
        joinedload(Compra.detalles).joinedload(DetalleCompra.presentacion).joinedload(PresentacionProducto.producto),
    )

    if id_proveedor is not None:
        query = query.filter(Compra.id_proveedor == id_proveedor)

    if estado_pago:
        query = query.filter(Compra.estado_pago == estado_pago)

    if estado_recepcion:
        query = query.filter(Compra.estado_recepcion == estado_recepcion)

    compras = query.order_by(Compra.fecha_pedido.desc()).all()

    return [_serializar_compra(db, compra) for compra in compras]


def _pagos_de_compra(db: Session, id_compra: int) -> list:
    """Pagos de la compra (registrados y anulados) con el nombre de cada origen."""
    pagos = (
        db.query(PagoCompra)
        .options(selectinload(PagoCompra.origenes), joinedload(PagoCompra.usuario))
        .filter(PagoCompra.id_compra == id_compra)
        .order_by(PagoCompra.fecha_pago.desc(), PagoCompra.id_pago_compra.desc())
        .all()
    )
    ids_caja = {o.id_origen for p in pagos for o in p.origenes if o.tipo_origen == "caja"}
    ids_bolsillo = {o.id_origen for p in pagos for o in p.origenes if o.tipo_origen == "bolsillo"}
    cajas = dict(db.query(Caja.id_caja, Caja.nombre).filter(Caja.id_caja.in_(ids_caja)).all()) if ids_caja else {}
    bolsillos = (
        dict(db.query(Bolsillo.id_bolsillo, Bolsillo.nombre).filter(Bolsillo.id_bolsillo.in_(ids_bolsillo)).all())
        if ids_bolsillo
        else {}
    )
    return [
        {
            "id_pago_compra": pago.id_pago_compra,
            "monto": pago.monto,
            "fecha_pago": pago.fecha_pago,
            "estado": pago.estado,
            "observaciones": pago.observaciones,
            "usuario": pago.usuario.nombre if pago.usuario else None,
            "origenes": [
                {
                    "id_pago_origen": origen.id_pago_origen,
                    "tipo_origen": origen.tipo_origen,
                    "id_origen": origen.id_origen,
                    "nombre_origen": (cajas if origen.tipo_origen == "caja" else bolsillos).get(origen.id_origen),
                    "monto": origen.monto,
                }
                for origen in pago.origenes
            ],
        }
        for pago in pagos
    ]


@router.get("/{id_compra}", response_model=CompraResponse)
def obtener_compra(id_compra: int, db: Session = Depends(get_db)):
    respuesta = _serializar_compra(db, _obtener_compra(db, id_compra))
    respuesta.pagos = _pagos_de_compra(db, id_compra)
    return respuesta


# ============================================================
# FACTURA (PDF o imagen)
# ============================================================

TIPOS_IMAGEN = ("image/jpeg", "image/png", "image/webp")


@router.post("/{id_compra}/factura", response_model=CompraResponse)
async def subir_factura(
    id_compra: int,
    archivo: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: Usuario = Depends(get_current_user),
):
    """Guarda la factura (PDF o imagen) y la deja en `archivo_factura` (servida en /uploads)."""
    compra = _obtener_compra(db, id_compra)

    try:
        if (archivo.content_type or "").lower() in TIPOS_IMAGEN:
            ruta = await guardar_imagen(archivo, "compras/facturas")
        else:
            ruta = await guardar_pdf(archivo, "compras/facturas")
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    anterior = compra.archivo_factura
    compra.archivo_factura = ruta
    try:
        registrar_log(
            db, user.id_usuario, "Factura de compra",
            f"Factura cargada en la compra {id_compra}", tabla="compras", commit=False,
        )
        db.commit()
    except Exception:
        db.rollback()
        eliminar_archivo(ruta)
        raise

    # Solo se borra el archivo anterior si lo guardó este mismo endpoint
    # (antes el campo admitía texto libre, p. ej. un número de factura).
    if anterior and anterior.replace("\\", "/").startswith("compras/facturas/"):
        eliminar_archivo(anterior)

    db.refresh(compra)
    respuesta = _serializar_compra(db, compra)
    respuesta.pagos = _pagos_de_compra(db, id_compra)
    return respuesta


# ============================================================
# CREAR Y ACTUALIZAR
# ============================================================

# Campos de la cabecera que una edición sin conexión puede comparar (valores_anteriores).
CAMPOS_EDITABLES_COMPRA = (
    "id_proveedor", "numero_factura", "archivo_factura",
    "fecha_entrega", "observaciones", "estado_pedido",
)


def _compra_por_clave(db: Session, clave: Optional[str]) -> Optional[Compra]:
    if not clave:
        return None
    return db.query(Compra).filter(Compra.clave_operacion == clave).first()


@router.post("/", response_model=CompraResponse)
def crear_compra(
    data: CompraCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    """
    Crea un pedido de compra (no mueve stock: eso ocurre al recibirla). Desde la cola
    de operaciones sin conexión (con clave_operacion, PLAN_OFFLINE.md B1) la misma
    clave repetida devuelve la compra ya creada, sin duplicarla. La fecha del pedido
    siempre es la del servidor; la del dispositivo se guarda aparte, informativa (D3).
    """
    existente = _compra_por_clave(db, data.clave_operacion)
    if existente is not None:
        return _serializar_compra(db, _obtener_compra(db, existente.id_compra))

    fecha_dispositivo = fecha_dispositivo_utc(data.fecha_registro_dispositivo)

    if not data.detalles:
        raise HTTPException(status_code=400, detail="La compra debe incluir al menos un detalle")
    if data.id_proveedor is None:
        raise HTTPException(status_code=400, detail="El proveedor es obligatorio")

    proveedor = _obtener_proveedor_de_compra(db, data.id_proveedor)

    try:
        compra = Compra(
            id_proveedor=proveedor.id_proveedor,
            numero_factura=data.numero_factura,
            archivo_factura=data.archivo_factura,
            fecha_entrega=data.fecha_entrega,
            observaciones=data.observaciones,
            fecha_pedido=ahora_utc(),
            total=Decimal("0"),
            estado_pedido="pendiente",
            estado_recepcion="pendiente",
            estado_pago="pendiente",
            clave_operacion=data.clave_operacion,
            fecha_registro_dispositivo=fecha_dispositivo,
        )
        dispositivo = registrar_dispositivo(db, leer_cabeceras(request), current_user.id_usuario)
        if dispositivo is not None:
            compra.id_dispositivo = dispositivo.id_dispositivo
        db.add(compra)
        db.flush()

        total = Decimal("0")
        for item in data.detalles:
            if item.cantidad_solicitada <= 0:
                raise HTTPException(status_code=400, detail="La cantidad solicitada debe ser mayor a 0")
            if _d(item.precio_pedido) <= 0:
                raise HTTPException(status_code=400, detail="El precio pedido debe ser mayor a 0")

            presentacion = db.get(PresentacionProducto, item.id_presentacion)
            if not presentacion or not presentacion.activo:
                raise HTTPException(status_code=404, detail=f"Presentación {item.id_presentacion} no encontrada o inactiva")
            if not presentacion.permite_compra:
                raise HTTPException(status_code=400, detail=f"La presentación {presentacion.nombre} no permite compras")
            if not presentacion.producto or not presentacion.producto.activo:
                raise HTTPException(status_code=400, detail=f"El producto de la presentación {presentacion.nombre} está inactivo")

            _asegurar_relacion_proveedor_producto(db, proveedor.id_proveedor, presentacion.id_producto)

            db.add(
                DetalleCompra(
                    id_compra=compra.id_compra,
                    id_producto=presentacion.id_producto,
                    id_presentacion=presentacion.id_presentacion,
                    factor_conversion=presentacion.cantidad_base,
                    cantidad_solicitada=item.cantidad_solicitada,
                    cantidad_recibida=0,
                    precio_pedido=_d(item.precio_pedido),
                    precio_recibido=None,
                    estado="pendiente",
                )
            )
            total += _d(item.cantidad_solicitada) * _d(item.precio_pedido)

        compra.total = total.quantize(Decimal("0.01"))
        registrar_log(db, current_user.id_usuario, "Crear compra", f"Compra creada para proveedor {proveedor.nombre}", tabla="compras", commit=False)
        db.commit()
        return _serializar_compra(db, _obtener_compra(db, compra.id_compra))
    except IntegrityError:
        db.rollback()
        # Dos envíos de la misma operación a la vez: el otro ya la creó.
        existente = _compra_por_clave(db, data.clave_operacion)
        if existente is not None:
            return _serializar_compra(db, _obtener_compra(db, existente.id_compra))
        raise
    except Exception:
        db.rollback()
        raise


@router.put("/{id_compra}", response_model=CompraResponse)
def actualizar_compra(
    id_compra: int,
    data: CompraUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    """
    Edita datos de la compra antes de recibirla. Los estados de
    recepción y de pago se calculan solos; el pedido solo puede pasar a
    'cancelada' si no tiene recepción ni pagos registrados.
    """
    compra = _obtener_compra(db, id_compra)
    if compra.fecha_recepcion is not None:
        raise HTTPException(status_code=400, detail="No se puede editar una compra ya recibida")

    if data.estado_recepcion is not None or data.estado_pago is not None:
        raise HTTPException(status_code=400, detail="Los estados de recepción y de pago se calculan automáticamente")

    # Edición hecha sin conexión: si otro dispositivo cambió algún campo → 409.
    verificar_valores_anteriores(compra, data.valores_anteriores, CAMPOS_EDITABLES_COMPRA, "La compra")

    try:
        if data.estado_pedido is not None and data.estado_pedido != compra.estado_pedido:
            if data.estado_pedido != "cancelada":
                raise HTTPException(status_code=400, detail="El pedido solo se puede cambiar a 'cancelada'")
            if compras_service.total_pagado(db, compra.id_compra) > 0:
                raise HTTPException(status_code=400, detail="Anule los pagos antes de cancelar la compra")
            compra.estado_pedido = "cancelada"

        if data.id_proveedor is not None:
            compra.id_proveedor = _obtener_proveedor_de_compra(db, data.id_proveedor).id_proveedor

        for campo in ("numero_factura", "archivo_factura", "fecha_entrega", "observaciones"):
            valor = getattr(data, campo)
            if valor is not None:
                setattr(compra, campo, valor)

        if data.valores_anteriores is not None:
            # Operación de la cola: se anota la actividad del dispositivo.
            registrar_dispositivo(db, leer_cabeceras(request), current_user.id_usuario)

        registrar_log(db, current_user.id_usuario, "Actualizar compra", f"Compra actualizada: {compra.id_compra}", tabla="compras", commit=False)
        db.commit()
        return _serializar_compra(db, _obtener_compra(db, compra.id_compra))
    except Exception:
        db.rollback()
        raise


# ============================================================
# RECEPCIÓN
# ============================================================

@router.post("/{id_compra}/recepcion", response_model=CompraResponse)
def recibir_compra(
    id_compra: int,
    data: RecepcionCompraCreate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    compra = _obtener_compra(db, id_compra)
    if compra.fecha_recepcion is not None:
        raise HTTPException(status_code=400, detail="Esta compra ya fue recibida")
    if compra.estado_pedido == "cancelada":
        raise HTTPException(status_code=400, detail="No se puede recibir una compra cancelada")

    almacen_destino = db.query(Almacen).filter(Almacen.id_almacen == (data.id_almacen_destino or ALMACEN_POR_DEFECTO_ID)).first()
    if not almacen_destino or not almacen_destino.activo:
        raise HTTPException(status_code=404, detail="Almacén destino no encontrado o inactivo")

    mapa_detalles = {detalle.id_detalle_compra: detalle for detalle in compra.detalles}
    alertas: List[AlertaCompraResponse] = []

    try:
        for item in data.detalles:
            detalle = mapa_detalles.get(item.id_detalle_compra)
            if not detalle:
                raise HTTPException(status_code=404, detail=f"Detalle {item.id_detalle_compra} no encontrado")
            if item.cantidad_recibida < 0:
                raise HTTPException(status_code=400, detail="La cantidad recibida no puede ser negativa")
            if item.cantidad_recibida > detalle.cantidad_solicitada:
                raise HTTPException(status_code=400, detail="No se puede recibir más de lo solicitado")

            precio_recibido = _d(item.precio_recibido) if item.precio_recibido is not None else _d(detalle.precio_pedido)
            if precio_recibido <= 0:
                raise HTTPException(status_code=400, detail="El precio recibido debe ser mayor a 0")

            detalle.cantidad_recibida = item.cantidad_recibida
            detalle.precio_recibido = precio_recibido
            if item.cantidad_recibida == 0:
                detalle.estado = "no_recibido"
            elif item.cantidad_recibida < detalle.cantidad_solicitada:
                detalle.estado = "parcial"
            else:
                detalle.estado = "completo"

            if item.cantidad_recibida > 0:
                compras_service.registrar_entrada_recepcion(
                    db,
                    detalle=detalle,
                    cantidad=item.cantidad_recibida,
                    id_almacen=almacen_destino.id_almacen,
                    id_usuario=current_user.id_usuario,
                    id_compra=compra.id_compra,
                )

            alerta = _alerta_precio(db, compra, detalle, precio_recibido)
            if alerta:
                alertas.append(alerta)

            if precio_recibido != _d(detalle.precio_pedido):
                registrar_log(
                    db,
                    current_user.id_usuario,
                    "Cambio de precio durante recepción",
                    f"Detalle {detalle.id_detalle_compra}: {detalle.precio_pedido} -> {precio_recibido}",
                    tabla="compras",
                    commit=False,
                )

        compra.fecha_recepcion = ahora_utc()
        compra.estado_recepcion = _estado_recepcion_desde_detalles(compra.detalles)
        if any(det.cantidad_recibida > 0 for det in compra.detalles):
            compra.estado_pedido = "completada"
        compra.total = sum((_subtotal_recibido(det) for det in compra.detalles), Decimal("0")).quantize(Decimal("0.01"))
        compras_service.recalcular_estado_pago(compra, compras_service.total_pagado(db, compra.id_compra))

        registrar_log(db, current_user.id_usuario, "Recepción de compra", f"Recepción registrada para compra {compra.id_compra}", tabla="compras", commit=False)
        db.commit()
        respuesta = _serializar_compra(db, _obtener_compra(db, compra.id_compra))
        if alertas:
            respuesta.__dict__["alertas"] = alertas
        return respuesta
    except Exception:
        db.rollback()
        raise


# ============================================================
# PAGOS
# ============================================================

@router.post("/{id_compra}/pagos", response_model=PagoCompraResponse)
def registrar_pago_compra(
    id_compra: int,
    data: PagoCompraCreate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    try:
        pago = compras_service.registrar_pago(
            db,
            id_compra=id_compra,
            monto=data.monto,
            origenes=[
                OrigenPago(
                    tipo_origen=origen.tipo_origen,
                    id_origen=origen.id_origen,
                    monto=origen.monto,
                    observaciones=origen.observaciones,
                )
                for origen in data.origenes
            ],
            id_usuario=current_user.id_usuario,
            observaciones=data.observaciones,
        )

        registrar_log(db, current_user.id_usuario, "Pago de compra", f"Pago registrado para compra {id_compra}", tabla="compras", commit=False)
        db.commit()
        db.refresh(pago)
        return PagoCompraResponse(
            id_pago_compra=pago.id_pago_compra,
            id_compra=pago.id_compra,
            id_usuario=pago.id_usuario,
            monto=pago.monto,
            fecha_pago=pago.fecha_pago,
            estado=pago.estado,
            observaciones=pago.observaciones,
            origenes=pago.origenes,
        )
    except Exception:
        db.rollback()
        raise


@router.post("/pagos/{id_pago_compra}/anular", response_model=AnularPagoResponse)
def anular_pago_compra(
    id_pago_compra: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    try:
        pago = compras_service.anular_pago(db, id_pago_compra=id_pago_compra, id_usuario=current_user.id_usuario)
        compra = db.get(Compra, pago.id_compra)
        total_pagado = compras_service.total_pagado(db, compra.id_compra)

        registrar_log(db, current_user.id_usuario, "Anular pago", f"Pago anulado: {pago.id_pago_compra}", tabla="compras", commit=False)
        db.commit()
        return AnularPagoResponse(
            id_pago_compra=pago.id_pago_compra,
            estado=pago.estado,
            saldo_pendiente=_saldo_pendiente(compra, total_pagado),
            total_pagado=total_pagado,
        )
    except Exception:
        db.rollback()
        raise


# ============================================================
# DEVOLUCIONES
# ============================================================

@router.post("/{id_compra}/devoluciones", response_model=DevolucionCompraResponse)
def registrar_devolucion_compra(
    id_compra: int,
    data: DevolucionCompraCreate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    """
    Devolución por pérdida o mercancía defectuosa (lata vacía, vencido,
    dañado). Solo registra la devolución y descuenta inventario: no
    mueve dinero ni cambia lo que se le debe al proveedor (REGLAS.md
    §5.13). Cada línea puede ir en presentaciones o en unidades base.
    """
    compra = _obtener_compra(db, id_compra)
    if compra.fecha_recepcion is None:
        raise HTTPException(status_code=400, detail="No se puede devolver una compra no recibida")
    if not data.detalles:
        raise HTTPException(status_code=400, detail="La devolución debe incluir al menos un detalle")

    almacen_id = data.id_almacen or ALMACEN_POR_DEFECTO_ID

    try:
        devolucion = DevolucionCompra(
            id_compra=compra.id_compra,
            id_usuario=current_user.id_usuario,
            fecha=ahora_utc(),
            estado="registrada",
            observaciones=data.observaciones or data.motivo,
        )
        db.add(devolucion)
        db.flush()

        detalles_respuesta = []

        for item in data.detalles:
            detalle = next((d for d in compra.detalles if d.id_detalle_compra == item.id_detalle_compra), None)
            if not detalle:
                raise HTTPException(status_code=404, detail=f"Detalle {item.id_detalle_compra} no encontrado")
            if item.cantidad <= 0:
                raise HTTPException(status_code=400, detail="La cantidad a devolver debe ser mayor a 0")

            factor = int(detalle.factor_conversion or 1)
            unidades_devolver = item.cantidad if item.unidad == "base" else item.cantidad * factor

            # Límite en unidades base: lo recibido menos lo ya devuelto.
            devuelto_anterior = (
                db.query(func.coalesce(func.sum(DetalleDevolucionCompra.cantidad_base), 0))
                .join(DevolucionCompra, DevolucionCompra.id_devolucion == DetalleDevolucionCompra.id_devolucion)
                .filter(
                    DetalleDevolucionCompra.id_detalle_compra == detalle.id_detalle_compra,
                    DevolucionCompra.estado != "rechazada",
                )
                .scalar()
            )
            maximo = int(detalle.cantidad_recibida or 0) * factor - int(devuelto_anterior or 0)
            if unidades_devolver > maximo:
                raise HTTPException(
                    status_code=400,
                    detail=f"No se puede devolver más de lo recibido (máximo {maximo} unidades base)",
                )

            compras_service.registrar_salida_devolucion(
                db,
                detalle=detalle,
                cantidad=item.cantidad,
                id_almacen=almacen_id,
                id_usuario=current_user.id_usuario,
                id_compra=compra.id_compra,
                unidad=item.unidad,
            )

            # En unidades base se registra con la presentación base.
            if item.unidad == "base":
                presentacion_devuelta = compras_service.obtener_presentacion_base(db, detalle.id_producto)
                factor_devuelto = 1
            else:
                presentacion_devuelta = detalle.presentacion
                factor_devuelto = factor

            detalle_devolucion = DetalleDevolucionCompra(
                id_devolucion=devolucion.id_devolucion,
                id_detalle_compra=detalle.id_detalle_compra,
                id_producto=detalle.id_producto,
                id_presentacion=presentacion_devuelta.id_presentacion,
                factor_conversion=factor_devuelto,
                cantidad=item.cantidad,
                motivo=item.motivo or data.motivo,
            )
            db.add(detalle_devolucion)
            db.flush()
            detalles_respuesta.append(detalle_devolucion)

        registrar_log(db, current_user.id_usuario, "Devolución de compra", f"Devolución registrada para compra {compra.id_compra}", tabla="compras", commit=False)
        db.commit()
        return DevolucionCompraResponse(
            id_devolucion=devolucion.id_devolucion,
            id_compra=devolucion.id_compra,
            id_usuario=devolucion.id_usuario,
            fecha=devolucion.fecha,
            estado=devolucion.estado,
            observaciones=devolucion.observaciones,
            motivo=data.motivo,
            detalles=[
                {
                    "id_detalle_devolucion": d.id_detalle_devolucion,
                    "id_detalle_compra": d.id_detalle_compra,
                    "id_producto": d.id_producto,
                    "id_presentacion": d.id_presentacion,
                    "factor_conversion": d.factor_conversion,
                    "cantidad": d.cantidad,
                    "cantidad_base": d.cantidad * d.factor_conversion,
                    "motivo": d.motivo,
                }
                for d in detalles_respuesta
            ],
        )
    except Exception:
        db.rollback()
        raise


# ============================================================
# COMPENSACIONES (REGLAS.md §5.14)
# ============================================================
# Dinero de un bolsillo que una caja adelantó para pagar una compra.
# Crear solo registra lo pendiente; abonar mueve el dinero del bolsillo
# a la caja que adelantó el pago.

@router.post("/compensaciones", response_model=CompensacionResponse)
def crear_compensacion(
    data: CompensacionCreate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    try:
        compensacion = compras_service.crear_compensacion(
            db,
            id_caja=data.id_caja,
            id_bolsillo=data.id_bolsillo,
            monto=data.monto_original,
            id_usuario=current_user.id_usuario,
            id_compra=data.id_compra,
            id_pago_compra=data.id_pago_compra,
            observaciones=data.observaciones,
        )
        registrar_log(db, current_user.id_usuario, "Crear compensación", f"Compensación creada por {data.monto_original}", tabla="compras", commit=False)
        db.commit()
        db.refresh(compensacion)
        return compensacion
    except Exception:
        db.rollback()
        raise


@router.post("/compensaciones/{id_compensacion}/abonar", response_model=CompensacionResponse)
def abonar_compensacion(
    id_compensacion: int,
    monto: Decimal = Query(..., gt=0),
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    try:
        compensacion = compras_service.abonar_compensacion(
            db,
            id_compensacion=id_compensacion,
            monto=monto,
            id_usuario=current_user.id_usuario,
        )
        registrar_log(db, current_user.id_usuario, "Abonar compensación", f"Compensación {id_compensacion} abonada por {monto}", tabla="compras", commit=False)
        db.commit()
        db.refresh(compensacion)
        return compensacion
    except Exception:
        db.rollback()
        raise


# ============================================================
# REPORTES
# ============================================================

@router.get("/reportes/compras-pendientes", response_model=List[CompraPendientePagoResponse])
def compras_pendientes_pago(db: Session = Depends(get_db)):
    compras = (
        db.query(Compra)
        .options(joinedload(Compra.proveedor))
        .filter(Compra.estado_pago.in_(["pendiente", "parcial"]), Compra.estado_pedido != "cancelada")
        .order_by(Compra.fecha_pedido.desc())
        .all()
    )
    resultado = []
    for compra in compras:
        total_pagado = compras_service.total_pagado(db, compra.id_compra)
        resultado.append(
            CompraPendientePagoResponse(
                id_compra=compra.id_compra,
                proveedor=compra.proveedor.nombre if compra.proveedor else None,
                total=compra.total,
                total_pagado=total_pagado,
                saldo_pendiente=_saldo_pendiente(compra, total_pagado),
                estado_pago=compra.estado_pago,
                fecha_pedido=compra.fecha_pedido,
                numero_factura=compra.numero_factura,
            )
        )
    return resultado


@router.get("/reportes/historial-precios", response_model=List[HistorialPrecioResponse])
def historial_precios(
    id_producto: Optional[int] = Query(None),
    id_proveedor: Optional[int] = Query(None),
    desde: Optional[datetime] = Query(None),
    hasta: Optional[datetime] = Query(None),
    db: Session = Depends(get_db),
):
    query = (
        db.query(
            Compra.id_compra,
            DetalleCompra.id_detalle_compra,
            DetalleCompra.id_producto,
            DetalleCompra.id_presentacion,
            DetalleCompra.factor_conversion,
            Producto.nombre.label("producto"),
            PresentacionProducto.nombre.label("presentacion"),
            Compra.fecha_pedido,
            Compra.fecha_recepcion,
            Compra.fecha_entrega,
            DetalleCompra.precio_pedido,
            DetalleCompra.precio_recibido,
            DetalleCompra.cantidad_solicitada,
            DetalleCompra.cantidad_recibida,
            Proveedor.nombre.label("proveedor"),
        )
        .join(DetalleCompra, DetalleCompra.id_compra == Compra.id_compra)
        .join(Producto, Producto.id_producto == DetalleCompra.id_producto)
        .join(PresentacionProducto, PresentacionProducto.id_presentacion == DetalleCompra.id_presentacion)
        .outerjoin(Proveedor, Proveedor.id_proveedor == Compra.id_proveedor)
    )

    if id_producto is not None:
        query = query.filter(DetalleCompra.id_producto == id_producto)
    if id_proveedor is not None:
        query = query.filter(Compra.id_proveedor == id_proveedor)
    if desde is not None:
        query = query.filter(Compra.fecha_pedido >= desde)
    if hasta is not None:
        query = query.filter(Compra.fecha_pedido <= hasta)

    filas = query.order_by(Compra.fecha_pedido.desc()).all()
    return [
        HistorialPrecioResponse(
            id_compra=f.id_compra,
            id_detalle_compra=f.id_detalle_compra,
            id_producto=f.id_producto,
            id_presentacion=f.id_presentacion,
            factor_conversion=f.factor_conversion,
            producto=f.producto,
            presentacion=f.presentacion,
            proveedor=f.proveedor,
            fecha_pedido=f.fecha_pedido,
            fecha_recepcion=f.fecha_recepcion,
            fecha_entrega=f.fecha_entrega,
            precio_pedido=f.precio_pedido,
            precio_recibido=f.precio_recibido,
            cantidad_solicitada=f.cantidad_solicitada,
            cantidad_recibida=f.cantidad_recibida,
        )
        for f in filas
    ]


@router.get("/reportes/compensaciones-pendientes", response_model=List[CompensacionPendienteResponse])
def compensaciones_pendientes(db: Session = Depends(get_db)):
    compensaciones = (
        db.query(Compensacion)
        .options(joinedload(Compensacion.caja), joinedload(Compensacion.bolsillo))
        .filter(Compensacion.estado.in_(["pendiente", "parcial"]))
        .all()
    )
    return [
        CompensacionPendienteResponse(
            id_compensacion=c.id_compensacion,
            caja=c.caja.nombre if c.caja else str(c.id_caja),
            bolsillo=c.bolsillo.nombre if c.bolsillo else str(c.id_bolsillo),
            monto_original=c.monto_original,
            monto_compensado=c.monto_compensado,
            monto_pendiente=_d(c.monto_original) - _d(c.monto_compensado),
            estado=c.estado,
        )
        for c in compensaciones
    ]


@router.get("/reportes/libro-mayor", response_model=List[LibroMayorResponse])
def reporte_libro_mayor(
    desde: Optional[datetime] = Query(None),
    hasta: Optional[datetime] = Query(None),
    tipo_movimiento: Optional[str] = Query(None),
    origen_tipo: Optional[str] = Query(None),
    destino_tipo: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(LibroMayor)
    if desde is not None:
        query = query.filter(LibroMayor.fecha >= desde)
    if hasta is not None:
        query = query.filter(LibroMayor.fecha <= hasta)
    if tipo_movimiento:
        query = query.filter(LibroMayor.tipo_movimiento == tipo_movimiento)
    if origen_tipo:
        query = query.filter(LibroMayor.origen_tipo == origen_tipo)
    if destino_tipo:
        query = query.filter(LibroMayor.destino_tipo == destino_tipo)
    return query.order_by(LibroMayor.fecha.desc(), LibroMayor.id_movimiento.desc()).all()


@router.get("/{id_compra}/alertas", response_model=List[AlertaCompraResponse])
def alertas_compra(id_compra: int, db: Session = Depends(get_db)):
    compra = _obtener_compra(db, id_compra)
    total_pagado = compras_service.total_pagado(db, id_compra)
    alertas: List[AlertaCompraResponse] = []

    saldo = _saldo_pendiente(compra, total_pagado)
    if saldo > 0 and compra.estado_pedido != "cancelada":
        alertas.append(
            AlertaCompraResponse(
                tipo="compra_no_pagada",
                mensaje=f"La compra {compra.id_compra} tiene saldo pendiente de {saldo}",
                severidad="info",
                id_compra=compra.id_compra,
                id_proveedor=compra.id_proveedor,
            )
        )

    for detalle in compra.detalles:
        alerta = _alerta_precio(db, compra, detalle, _d(detalle.precio_recibido or detalle.precio_pedido))
        if alerta:
            alertas.append(alerta)

    return alertas
