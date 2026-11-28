"""
Compras: recepción, devoluciones, pagos y anulaciones (REGLAS.md §5,
§6 y §13).

Inventario:
    - Las compras se registran por presentación con factor_conversion
      histórico. Crear la compra no mueve inventario; la recepción sí.
    - Recepción de una presentación con descomponer_al_recibir: entra
      al stock como su presentación destino (p. ej. 1 paca -> 4 six
      packs). La unidad base entra como stock suelto; las demás
      presentaciones como selladas.
    - Devolución: descuenta exactamente lo que entró (las presentaciones
      resultantes si se descompuso). No reconstruye presentaciones
      superiores con sueltas; si no hay existencias, se rechaza.

Dinero:
    - Pago desde caja: salida de la caja por el servicio de dinero
      (exige saldo suficiente; Principal no puede quedar negativa).
    - Pago desde bolsillo: salida del bolsillo por bolsillos_service.
    - Un asiento 'pago_compra' por origen, ligado a la compra y al pago.
    - Anulación: reversión de cada asiento (el historial se conserva) y
      devolución del dinero a su origen.

Transacciones: solo flush(); el router hace commit.
"""
from dataclasses import dataclass
from decimal import Decimal
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, aliased

from app.core.tiempo import ahora_utc
from app.models.bolsillo import Bolsillo
from app.models.bolsilloMovimiento import BolsilloMovimiento
from app.models.cajas import Caja
from app.models.compensaciones import Compensacion
from app.models.compras import Compra
from app.models.detalle_compra import DetalleCompra
from app.models.inventario import Inventario
from app.models.inventario_presentaciones import InventarioPresentacion
from app.models.libro_mayor import LibroMayor
from app.models.pago_origen import PagoOrigen
from app.models.pagos_compra import PagoCompra
from app.models.presentaciones_producto import PresentacionProducto
from app.services import bolsillos_service
from app.services import dinero_service as dinero
from app.services.dinero_service import CAJA_PRINCIPAL, a_decimal
from app.utils.registrar_mov_inv import registrar_movimiento_inventario


# ============================================================
# INVENTARIO POR PRESENTACIÓN
# ============================================================

def obtener_inventario(db: Session, id_producto: int, id_almacen: int, crear: bool) -> Optional[Inventario]:
    inventario = (
        db.query(Inventario)
        .filter(Inventario.id_producto == id_producto, Inventario.id_almacen == id_almacen)
        .with_for_update()
        .first()
    )

    if not inventario and crear:
        inventario = Inventario(id_producto=id_producto, id_almacen=id_almacen, stock=0)
        db.add(inventario)
        db.flush()

    return inventario


def _existencia_sellada(db: Session, inventario: Inventario, presentacion: PresentacionProducto, crear: bool):
    existencia = (
        db.query(InventarioPresentacion)
        .filter(
            InventarioPresentacion.id_inventario == inventario.id_inventario,
            InventarioPresentacion.id_presentacion == presentacion.id_presentacion,
        )
        .with_for_update()
        .first()
    )

    if not existencia and crear:
        existencia = InventarioPresentacion(
            id_inventario=inventario.id_inventario,
            id_producto=presentacion.id_producto,
            id_presentacion=presentacion.id_presentacion,
            cantidad_sellada=0,
        )
        db.add(existencia)
        db.flush()

    return existencia


def agregar_existencia(db: Session, inventario: Inventario, presentacion: PresentacionProducto, cantidad: int) -> str:
    """Suma existencias de una presentación. Devuelve el tipo de stock."""
    if presentacion.cantidad_base == 1:
        inventario.stock = (inventario.stock or 0) + cantidad
        return "suelto"

    existencia = _existencia_sellada(db, inventario, presentacion, crear=True)
    existencia.cantidad_sellada = (existencia.cantidad_sellada or 0) + cantidad
    return "sellado"


def quitar_existencia(db: Session, inventario: Optional[Inventario], presentacion: PresentacionProducto, cantidad: int) -> str:
    """
    Resta existencias de una presentación concreta. No abre ni arma
    otras presentaciones: si no alcanza, rechaza explicando el motivo.
    """
    nombre = f"{presentacion.nombre} de {presentacion.producto.nombre}"

    if presentacion.cantidad_base == 1:
        disponible = (inventario.stock or 0) if inventario else 0

        if disponible < cantidad:
            raise HTTPException(
                status_code=400,
                detail=f"No hay existencias suficientes de {nombre}: disponibles {disponible}, requeridas {cantidad}",
            )

        inventario.stock = disponible - cantidad
        return "suelto"

    existencia = _existencia_sellada(db, inventario, presentacion, crear=False) if inventario else None
    disponible = (existencia.cantidad_sellada or 0) if existencia else 0

    if disponible < cantidad:
        raise HTTPException(
            status_code=400,
            detail=(
                f"No hay existencias selladas suficientes de {nombre}: disponibles {disponible}, "
                f"requeridas {cantidad}. No se reconstruyen presentaciones con unidades sueltas."
            ),
        )

    existencia.cantidad_sellada = disponible - cantidad
    return "sellado"


@dataclass
class DestinoRecepcion:
    presentacion: PresentacionProducto
    cantidad: int


def destino_recepcion(db: Session, presentacion: PresentacionProducto, cantidad: int) -> DestinoRecepcion:
    """
    Presentación y cantidad con las que entra al stock lo recibido.
    Con descomponer_al_recibir entra como la presentación destino.
    """
    if not presentacion.descomponer_al_recibir or not presentacion.id_presentacion_destino:
        return DestinoRecepcion(presentacion=presentacion, cantidad=cantidad)

    destino = db.get(PresentacionProducto, presentacion.id_presentacion_destino)

    if (
        not destino
        or destino.id_producto != presentacion.id_producto
        or destino.cantidad_base >= presentacion.cantidad_base
        or presentacion.cantidad_base % destino.cantidad_base != 0
    ):
        raise HTTPException(
            status_code=400,
            detail=f"La configuración de descomposición de {presentacion.nombre} no es válida",
        )

    return DestinoRecepcion(
        presentacion=destino,
        cantidad=cantidad * (presentacion.cantidad_base // destino.cantidad_base),
    )


def registrar_entrada_recepcion(
    db: Session,
    *,
    detalle: DetalleCompra,
    cantidad: int,
    id_almacen: int,
    id_usuario: int,
    id_compra: int,
) -> None:
    presentacion = detalle.presentacion
    destino = destino_recepcion(db, presentacion, cantidad)
    inventario = obtener_inventario(db, detalle.id_producto, id_almacen, crear=True)
    tipo_stock = agregar_existencia(db, inventario, destino.presentacion, destino.cantidad)

    descompuesto = destino.presentacion.id_presentacion != presentacion.id_presentacion

    registrar_movimiento_inventario(
        db=db,
        id_producto=detalle.id_producto,
        tipo="entrada",
        cantidad=cantidad * detalle.factor_conversion,
        id_usuario=id_usuario,
        motivo=f"Recepción de compra {id_compra}" + (" (descompuesta al recibir)" if descompuesto else ""),
        id_almacen_destino=id_almacen,
        id_detalle_compra=detalle.id_detalle_compra,
        commit=False,
        id_presentacion=presentacion.id_presentacion,
        cantidad_presentacion=cantidad,
        factor_conversion=detalle.factor_conversion,
        tipo_stock="conversion" if descompuesto else tipo_stock,
        id_presentacion_destino=destino.presentacion.id_presentacion if descompuesto else None,
        cantidad_destino=destino.cantidad if descompuesto else None,
    )


def obtener_presentacion_base(db: Session, id_producto: int) -> PresentacionProducto:
    base = (
        db.query(PresentacionProducto)
        .filter(
            PresentacionProducto.id_producto == id_producto,
            PresentacionProducto.es_unidad_base.is_(True),
        )
        .first()
    )

    if not base:
        raise HTTPException(status_code=400, detail="El producto no tiene presentación base configurada")

    return base


def quitar_unidades_base(
    db: Session,
    *,
    inventario: Optional[Inventario],
    id_producto: int,
    unidades: int,
    id_almacen: int,
    id_usuario: int,
    motivo: str,
    id_detalle_compra: Optional[int] = None,
) -> None:
    """
    Retira unidades base (p. ej. una lata). Usa primero las sueltas; si
    no alcanzan, abre presentaciones selladas (la más pequeña primero) y
    registra cada apertura. Si aun así no alcanza, rechaza.
    """
    base = obtener_presentacion_base(db, id_producto)

    if not inventario:
        raise HTTPException(status_code=400, detail=f"No hay existencias de {base.producto.nombre} en el almacén")

    while (inventario.stock or 0) < unidades:
        sellada = (
            db.query(InventarioPresentacion, PresentacionProducto)
            .join(PresentacionProducto, PresentacionProducto.id_presentacion == InventarioPresentacion.id_presentacion)
            .filter(
                InventarioPresentacion.id_inventario == inventario.id_inventario,
                InventarioPresentacion.cantidad_sellada > 0,
                PresentacionProducto.cantidad_base > 1,
            )
            .order_by(PresentacionProducto.cantidad_base.asc())
            .with_for_update()
            .first()
        )

        if not sellada:
            raise HTTPException(
                status_code=400,
                detail=f"No hay existencias suficientes de {base.producto.nombre}: se requieren {unidades} unidades",
            )

        existencia, presentacion = sellada
        existencia.cantidad_sellada -= 1
        inventario.stock = (inventario.stock or 0) + presentacion.cantidad_base

        registrar_movimiento_inventario(
            db=db,
            id_producto=id_producto,
            tipo="apertura",
            cantidad=presentacion.cantidad_base,
            id_usuario=id_usuario,
            motivo=f"Apertura para {motivo.lower()}",
            id_almacen_origen=id_almacen,
            commit=False,
            id_presentacion=presentacion.id_presentacion,
            cantidad_presentacion=1,
            factor_conversion=presentacion.cantidad_base,
            tipo_stock="conversion",
            id_presentacion_destino=base.id_presentacion,
            cantidad_destino=presentacion.cantidad_base,
        )

    inventario.stock -= unidades

    registrar_movimiento_inventario(
        db=db,
        id_producto=id_producto,
        tipo="salida",
        cantidad=unidades,
        id_usuario=id_usuario,
        motivo=motivo,
        id_almacen_origen=id_almacen,
        id_detalle_compra=id_detalle_compra,
        commit=False,
        id_presentacion=base.id_presentacion,
        cantidad_presentacion=unidades,
        factor_conversion=1,
        tipo_stock="suelto",
    )


def registrar_salida_devolucion(
    db: Session,
    *,
    detalle: DetalleCompra,
    cantidad: int,
    id_almacen: int,
    id_usuario: int,
    id_compra: int,
    unidad: str = "presentacion",
) -> None:
    """
    Devolución (pérdida o mercancía defectuosa): solo inventario, sin
    dinero (REGLAS.md §5.13).
    unidad = 'presentacion': devuelve presentaciones completas de lo
    comprado (o las resultantes si se descompuso).
    unidad = 'base': devuelve unidades base (abre selladas si hace falta).
    """
    if unidad == "base":
        inventario = obtener_inventario(db, detalle.id_producto, id_almacen, crear=False)
        quitar_unidades_base(
            db,
            inventario=inventario,
            id_producto=detalle.id_producto,
            unidades=cantidad,
            id_almacen=id_almacen,
            id_usuario=id_usuario,
            motivo=f"Devolución de compra {id_compra}",
            id_detalle_compra=detalle.id_detalle_compra,
        )
        return

    presentacion = detalle.presentacion
    destino = destino_recepcion(db, presentacion, cantidad)
    inventario = obtener_inventario(db, detalle.id_producto, id_almacen, crear=False)
    tipo_stock = quitar_existencia(db, inventario, destino.presentacion, destino.cantidad)

    descompuesto = destino.presentacion.id_presentacion != presentacion.id_presentacion

    registrar_movimiento_inventario(
        db=db,
        id_producto=detalle.id_producto,
        tipo="salida",
        cantidad=cantidad * detalle.factor_conversion,
        id_usuario=id_usuario,
        motivo=f"Devolución de compra {id_compra}",
        id_almacen_origen=id_almacen,
        id_detalle_compra=detalle.id_detalle_compra,
        commit=False,
        id_presentacion=presentacion.id_presentacion,
        cantidad_presentacion=cantidad,
        factor_conversion=detalle.factor_conversion,
        tipo_stock="conversion" if descompuesto else tipo_stock,
        id_presentacion_destino=destino.presentacion.id_presentacion if descompuesto else None,
        cantidad_destino=destino.cantidad if descompuesto else None,
    )


# ============================================================
# PAGOS
# ============================================================

def total_pagado(db: Session, id_compra: int) -> Decimal:
    total = (
        db.query(func.coalesce(func.sum(PagoCompra.monto), 0))
        .filter(PagoCompra.id_compra == id_compra, PagoCompra.estado == "registrado")
        .scalar()
    )
    return a_decimal(total)


def recalcular_estado_pago(compra: Compra, pagado: Decimal) -> None:
    if pagado <= 0:
        compra.estado_pago = "pendiente"
    elif pagado < a_decimal(compra.total):
        compra.estado_pago = "parcial"
    else:
        compra.estado_pago = "pagada"


@dataclass
class OrigenPago:
    tipo_origen: str   # 'caja' | 'bolsillo'
    id_origen: int
    monto: Decimal
    observaciones: Optional[str] = None


def registrar_pago(
    db: Session,
    *,
    id_compra: int,
    monto,
    origenes: List[OrigenPago],
    id_usuario: int,
    observaciones: Optional[str] = None,
) -> PagoCompra:
    monto = a_decimal(monto)

    if monto <= 0:
        raise HTTPException(status_code=400, detail="El monto debe ser mayor a 0")

    if not origenes:
        raise HTTPException(status_code=400, detail="Debe indicar al menos un origen del pago")

    for origen in origenes:
        if origen.tipo_origen not in ("caja", "bolsillo"):
            raise HTTPException(status_code=400, detail="Origen de pago inválido")
        if a_decimal(origen.monto) <= 0:
            raise HTTPException(status_code=400, detail="Cada origen del pago debe tener un monto mayor a 0")

    if sum((a_decimal(o.monto) for o in origenes), Decimal("0.00")) != monto:
        raise HTTPException(status_code=400, detail="La suma de origenes debe ser igual al monto del pago")

    # Bloquea la compra: dos pagos simultáneos no pueden superar el saldo.
    compra = db.query(Compra).filter(Compra.id_compra == id_compra).with_for_update().first()

    if not compra:
        raise HTTPException(status_code=404, detail="Compra no encontrada")

    if compra.estado_pedido == "cancelada":
        raise HTTPException(status_code=400, detail="No se pueden registrar pagos a una compra cancelada")

    pagado = total_pagado(db, compra.id_compra)
    saldo = a_decimal(compra.total) - pagado

    if monto > saldo:
        raise HTTPException(status_code=400, detail=f"No se puede pagar más del saldo pendiente (${max(saldo, Decimal('0'))})")

    # Orden de bloqueo único: cajas en orden de id. Un pago desde
    # bolsillo usa Principal como candado del disponible, así que se
    # incluye aquí para no bloquearla después de otra caja.
    ids_caja = [o.id_origen for o in origenes if o.tipo_origen == "caja"]
    if any(o.tipo_origen == "bolsillo" for o in origenes):
        ids_caja.append(CAJA_PRINCIPAL)
    if ids_caja:
        dinero.bloquear_cajas(db, ids_caja)

    pago = PagoCompra(
        id_compra=compra.id_compra,
        id_usuario=id_usuario,
        monto=monto,
        estado="registrado",
        observaciones=observaciones,
        fecha_pago=ahora_utc(),
    )
    db.add(pago)
    db.flush()

    datos_libro = dict(
        id_compra=compra.id_compra,
        id_pago_compra=pago.id_pago_compra,
        referencia_tipo="pago_compra",
        referencia_id=pago.id_pago_compra,
        concepto=f"Pago de compra {compra.id_compra}",
    )

    for origen in origenes:
        monto_origen = a_decimal(origen.monto)

        if origen.tipo_origen == "caja":
            dinero.debitar_caja(
                db,
                id_caja=origen.id_origen,
                monto=monto_origen,
                tipo="pago_compra",
                id_usuario=id_usuario,
                destino_tipo="proveedor",
                destino_id=compra.id_proveedor,
                observaciones=origen.observaciones or observaciones,
                **datos_libro,
            )
        else:
            bolsillos_service.mover_bolsillo(
                db,
                tipo="pago",
                id_bolsillo=origen.id_origen,
                monto=monto_origen,
                id_usuario=id_usuario,
                motivo=origen.observaciones or f"Pago compra {compra.id_compra}",
                destino_pago=("proveedor", compra.id_proveedor),
                tipo_libro="pago_compra",
                extra_libro=datos_libro,
            )

        db.add(
            PagoOrigen(
                id_pago_compra=pago.id_pago_compra,
                tipo_origen=origen.tipo_origen,
                id_origen=origen.id_origen,
                monto=monto_origen,
                observaciones=origen.observaciones,
            )
        )

    recalcular_estado_pago(compra, pagado + monto)
    db.flush()

    return pago


def anular_pago(db: Session, *, id_pago_compra: int, id_usuario: int) -> PagoCompra:
    """
    Anula un pago: revierte cada asiento (el dinero vuelve a su caja o
    bolsillo) y conserva el historial. No se puede anular dos veces.
    """
    pago = (
        db.query(PagoCompra)
        .filter(PagoCompra.id_pago_compra == id_pago_compra)
        .with_for_update()
        .first()
    )

    if not pago:
        raise HTTPException(status_code=404, detail="Pago no encontrado")

    if pago.estado == "anulado":
        raise HTTPException(status_code=400, detail="El pago ya está anulado")

    compra = db.query(Compra).filter(Compra.id_compra == pago.id_compra).with_for_update().first()

    reversion = aliased(LibroMayor)
    asientos = (
        db.query(LibroMayor)
        .outerjoin(reversion, reversion.id_movimiento_revertido == LibroMayor.id_movimiento)
        .filter(
            LibroMayor.id_pago_compra == pago.id_pago_compra,
            LibroMayor.tipo_movimiento == "pago_compra",
            LibroMayor.estado == "activo",
            reversion.id_movimiento.is_(None),
        )
        .order_by(LibroMayor.id_movimiento)
        .all()
    )

    ids_caja = [a.origen_id for a in asientos if a.origen_tipo == "caja"]
    if ids_caja:
        dinero.bloquear_cajas(db, ids_caja)

    for asiento in asientos:
        dinero.revertir_movimiento(
            db,
            id_movimiento=asiento.id_movimiento,
            id_usuario=id_usuario,
            motivo=f"Anulación del pago de compra {pago.id_pago_compra}",
        )

        # El servicio de dinero actualiza las cajas; el saldo del bolsillo
        # se devuelve aquí y queda en su historial.
        if asiento.origen_tipo == "bolsillo":
            bolsillo = (
                db.query(Bolsillo)
                .filter(Bolsillo.id_bolsillo == asiento.origen_id)
                .with_for_update()
                .first()
            )
            bolsillo.saldo_actual = a_decimal(bolsillo.saldo_actual) + a_decimal(asiento.monto)
            db.add(
                BolsilloMovimiento(
                    id_bolsillo=bolsillo.id_bolsillo,
                    id_caja=CAJA_PRINCIPAL,
                    id_usuario=id_usuario,
                    tipo="entrada",
                    monto=a_decimal(asiento.monto),
                    motivo=f"Anulación del pago de compra {compra.id_compra}",
                    fecha=ahora_utc(),
                )
            )

    pago.estado = "anulado"
    db.flush()
    recalcular_estado_pago(compra, total_pagado(db, compra.id_compra))
    db.flush()

    return pago


# ============================================================
# COMPENSACIONES (REGLAS.md §5.14)
# ============================================================

def crear_compensacion(
    db: Session,
    *,
    id_caja: int,
    id_bolsillo: int,
    monto,
    id_usuario: int,
    id_compra: Optional[int] = None,
    id_pago_compra: Optional[int] = None,
    observaciones: Optional[str] = None,
) -> Compensacion:
    """
    Registra que la caja id_caja adelantó dinero que debía salir del
    bolsillo id_bolsillo. No mueve dinero (eso ocurre al abonar).
    """
    monto = a_decimal(monto)

    if monto <= 0:
        raise HTTPException(status_code=400, detail="Monto inválido")

    if not db.get(Caja, id_caja):
        raise HTTPException(status_code=404, detail="Caja no encontrada")

    bolsillo = db.get(Bolsillo, id_bolsillo)
    if not bolsillo or not bolsillo.activo:
        raise HTTPException(status_code=404, detail="Bolsillo no encontrado o inactivo")

    if id_pago_compra is not None:
        pago = db.query(PagoCompra).filter(PagoCompra.id_pago_compra == id_pago_compra).with_for_update().first()

        if not pago or pago.estado != "registrado":
            raise HTTPException(status_code=400, detail="El pago de compra no existe o está anulado")

        if id_compra is not None and id_compra != pago.id_compra:
            raise HTTPException(status_code=400, detail="El pago no pertenece a la compra indicada")

        id_compra = pago.id_compra

        # La caja debe haber adelantado ese dinero en el pago.
        aportado = sum(
            (a_decimal(o.monto) for o in pago.origenes if o.tipo_origen == "caja" and o.id_origen == id_caja),
            Decimal("0.00"),
        )

        if aportado <= 0:
            raise HTTPException(status_code=400, detail="La caja indicada no participó en ese pago")

        ya_registrado = a_decimal(
            db.query(func.coalesce(func.sum(Compensacion.monto_original), 0))
            .filter(
                Compensacion.id_pago_compra == id_pago_compra,
                Compensacion.id_caja == id_caja,
                Compensacion.estado != "anulada",
            )
            .scalar()
        )

        if ya_registrado + monto > aportado:
            raise HTTPException(
                status_code=400,
                detail=f"La compensación supera lo que la caja aportó al pago (${aportado}, ya registrado ${ya_registrado})",
            )

    compensacion = Compensacion(
        id_caja=id_caja,
        id_bolsillo=id_bolsillo,
        id_compra=id_compra,
        id_pago_compra=id_pago_compra,
        monto_original=monto,
        monto_compensado=Decimal("0.00"),
        estado="pendiente",
        fecha_creacion=ahora_utc(),
        id_usuario=id_usuario,
        observaciones=observaciones,
    )
    db.add(compensacion)
    db.flush()

    return compensacion


def abonar_compensacion(db: Session, *, id_compensacion: int, monto, id_usuario: int) -> Compensacion:
    """
    Compensa (total o parcialmente): salida del bolsillo e ingreso del
    mismo importe a la caja que adelantó el pago. No modifica el pago
    original. Exige saldo en el bolsillo y no supera lo pendiente.
    """
    monto = a_decimal(monto)

    if monto <= 0:
        raise HTTPException(status_code=400, detail="El monto debe ser mayor que cero")

    compensacion = (
        db.query(Compensacion)
        .filter(Compensacion.id_compensacion == id_compensacion)
        .with_for_update()
        .first()
    )

    if not compensacion:
        raise HTTPException(status_code=404, detail="Compensación no encontrada")

    if compensacion.estado == "anulada":
        raise HTTPException(status_code=400, detail="La compensación está anulada")

    pendiente = a_decimal(compensacion.monto_original) - a_decimal(compensacion.monto_compensado)

    if monto > pendiente:
        raise HTTPException(status_code=400, detail=f"El monto supera el pendiente (${pendiente})")

    # Bloqueo en orden de id: Principal (candado del disponible) y la caja.
    dinero.bloquear_cajas(db, [CAJA_PRINCIPAL, compensacion.id_caja])

    bolsillos_service.mover_bolsillo(
        db,
        tipo="pago",
        id_bolsillo=compensacion.id_bolsillo,
        monto=monto,
        id_usuario=id_usuario,
        motivo=f"Compensación {compensacion.id_compensacion} a la caja {compensacion.id_caja}",
        destino_pago=("caja", compensacion.id_caja),
        tipo_libro="compensacion",
        extra_libro=dict(
            id_compra=compensacion.id_compra,
            id_pago_compra=compensacion.id_pago_compra,
            referencia_tipo="compensacion",
            referencia_id=compensacion.id_compensacion,
            concepto=f"Compensación {compensacion.id_compensacion}: bolsillo -> caja {compensacion.id_caja}",
        ),
    )

    compensacion.monto_compensado = a_decimal(compensacion.monto_compensado) + monto
    compensacion.fecha_ultima_compensacion = ahora_utc()
    compensacion.estado = (
        "compensada"
        if compensacion.monto_compensado >= a_decimal(compensacion.monto_original)
        else "parcial"
    )
    db.flush()

    return compensacion
