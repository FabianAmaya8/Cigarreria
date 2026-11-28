
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy import and_
from decimal import Decimal, InvalidOperation
from typing import Optional
import json
import os
import uuid

from app.database import get_db
from app.core.redis import redis_pos
from app.core.security import get_current_user
from app.core.tiempo import ahora_utc

from app.utils.registrar_logs import registrar_log

from app.schemas.pos import (
    POSAgregarProducto,
    POSEditarProducto,
    POSCerrarMesa,
    MetodoPagoResponse,
    POSCerrarMesaResponse,
    POSAgregarDistinto,
    POSAgregarAdicional,
    POSEditarDistinto
)

from app.services import cobros_service
from app.services.pagos_service import PagoRecibido

from app.models.productos import Producto
from app.models.presentaciones_producto import PresentacionProducto
from app.models.metodos_pago import MetodoPago
from app.models.inventario import Inventario
from app.models.inventario_presentaciones import InventarioPresentacion
from app.models.movimientos_inventario import MovimientoInventario
from app.models.usuarios import Usuario


router = APIRouter(
    prefix="/api/pos",
    tags=["POS"]
)


TTL_MESA = int(os.getenv("REDIS_TTL_MESA", 86400))

ID_VITRINA = 2


# =========================================================
# FUNCIONES GENERALES
# =========================================================

def crear_mesa(id_mesa: int) -> dict:
    return {
        "id_mesa": id_mesa,
        # Identificador único de la mesa: la venta o deuda lo guarda
        # como clave_operacion para que no se registre dos veces.
        "token": uuid.uuid4().hex,
        "estado": "abierta",
        "fecha_creacion": ahora_utc().isoformat(),
        "productos": [],
        "recargas": [],
        "chance": [],
        "adicionales": [],
        "seq_recarga": 1,
        "seq_chance": 1,
        "seq_adicional": 1,
        "total": 0
    }


def completar_mesa(mesa: dict) -> dict:
    """Agrega los campos que pueden faltar en mesas creadas antes."""
    mesa.setdefault("token", uuid.uuid4().hex)
    mesa.setdefault("productos", [])
    mesa.setdefault("recargas", [])
    mesa.setdefault("chance", [])
    mesa.setdefault("adicionales", [])
    mesa.setdefault("seq_recarga", 1)
    mesa.setdefault("seq_chance", 1)
    mesa.setdefault("seq_adicional", 1)
    return mesa


def obtener_mesa_redis(id_mesa: int) -> tuple[str, dict]:
    key = f"pos:mesa:{id_mesa}"
    mesa_data = redis_pos.get(key)

    mesa = json.loads(mesa_data) if mesa_data else crear_mesa(id_mesa)

    return key, completar_mesa(mesa)


def guardar_mesa_redis(key: str, mesa: dict) -> None:
    recalcular_total_mesa(mesa)

    redis_pos.setex(
        key,
        TTL_MESA,
        json.dumps(mesa, ensure_ascii=False)
    )


def calcular_totales_por_caja(mesa: dict) -> dict:
    return {
        "productos": sum(
            float(p.get("subtotal", 0))
            for p in mesa.get("productos", [])
        ),
        "recargas": sum(
            float(r.get("valor", 0))
            for r in mesa.get("recargas", [])
        ),
        "chance": sum(
            float(c.get("valor", 0))
            for c in mesa.get("chance", [])
        ),
        "adicionales": sum(
            float(a.get("valor", 0))
            for a in mesa.get("adicionales", [])
        )
    }


def recalcular_total_mesa(mesa: dict) -> None:
    totales = calcular_totales_por_caja(mesa)
    mesa["total"] = sum(totales.values())


def obtener_decimal(valor) -> Decimal:
    try:
        resultado = Decimal(str(valor))
    except (InvalidOperation, TypeError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="El valor recibido no es válido"
        )

    if not resultado.is_finite():
        raise HTTPException(
            status_code=400,
            detail="El valor debe ser un número válido"
        )

    return resultado


def validar_mesa_abierta(mesa: dict) -> None:
    if mesa.get("estado") == "cerrada":
        raise HTTPException(
            status_code=400,
            detail="La mesa ya está cerrada"
        )


# =========================================================
# INVENTARIO: CONSULTA Y SIMULACIÓN
# =========================================================

def obtener_stock_almacen(
    db: Session,
    id_producto: int,
    id_almacen: int,
    bloquear: bool = False
):
    consulta = db.query(Inventario).filter(
        Inventario.id_producto == id_producto,
        Inventario.id_almacen == id_almacen
    )

    if bloquear:
        consulta = consulta.with_for_update()

    inventario = consulta.first()

    if not inventario:
        raise HTTPException(
            status_code=400,
            detail=(
                f"No existe inventario para el producto "
                f"{id_producto} en el almacén {id_almacen}"
            )
        )

    consulta_selladas = db.query(
        InventarioPresentacion,
        PresentacionProducto
    ).join(
        PresentacionProducto,
        and_(
            InventarioPresentacion.id_presentacion
            == PresentacionProducto.id_presentacion,
            InventarioPresentacion.id_producto
            == PresentacionProducto.id_producto
        )
    ).filter(
        InventarioPresentacion.id_inventario
        == inventario.id_inventario
    )

    if bloquear:
        consulta_selladas = consulta_selladas.with_for_update()

    registros = consulta_selladas.all()

    selladas = {}

    for existencia, presentacion in registros:
        selladas[presentacion.id_presentacion] = {
            "existencia": existencia,
            "presentacion": presentacion,
            "cantidad": existencia.cantidad_sellada or 0,
            "factor": presentacion.cantidad_base
        }

    return {
        "inventario": inventario,
        "sueltas": inventario.stock or 0,
        "selladas": selladas
    }


def simular_consumo_presentacion(
    stock: dict,
    presentacion: PresentacionProducto,
    cantidad: int
) -> None:
    """
    Simula el descuento sin modificar la base de datos.

    Presentación base:
        1. Consume unidades sueltas.
        2. Si faltan, abre paquetes sellados.
        3. Consume las unidades necesarias.

    Presentación de varias unidades:
        1. Consume paquetes sellados de esa presentación.
        2. Si faltan, consume paquetes completos equivalentes
           desde unidades sueltas.
        3. Nunca mezcla una fracción de paquete.
    """

    if cantidad <= 0:
        raise HTTPException(
            status_code=400,
            detail="La cantidad debe ser mayor que cero"
        )

    factor = presentacion.cantidad_base

    if factor == 1:
        while stock["sueltas"] < cantidad:
            disponibles = [
                item
                for item in stock["selladas"].values()
                if item["cantidad"] > 0
                and item["factor"] > 1
            ]

            if not disponibles:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Stock insuficiente para "
                        f"{presentacion.producto.nombre}"
                    )
                )

            # Abrir primero el paquete compatible más pequeño.
            paquete = min(
                disponibles,
                key=lambda item: item["factor"]
            )

            paquete["cantidad"] -= 1
            stock["sueltas"] += paquete["factor"]

        stock["sueltas"] -= cantidad
        return

    existencia = stock["selladas"].get(
        presentacion.id_presentacion
    )

    cantidad_sellada = existencia["cantidad"] if existencia else 0

    consumir_selladas = min(cantidad, cantidad_sellada)

    if existencia:
        existencia["cantidad"] -= consumir_selladas

    restantes = cantidad - consumir_selladas
    unidades_necesarias = restantes * factor

    if stock["sueltas"] < unidades_necesarias:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Stock insuficiente para la presentación "
                f"{presentacion.nombre} de "
                f"{presentacion.producto.nombre}"
            )
        )

    stock["sueltas"] -= unidades_necesarias


def validar_carrito(
    db: Session,
    productos: list
) -> None:
    """
    Comprueba el inventario considerando todos los productos
    que ya están en la mesa.

    Esto evita que dos presentaciones diferentes del mismo
    producto reserven más unidades de las disponibles.
    """

    existencias = {}
    presentaciones = {}

    for item in productos:
        id_presentacion = item["id_presentacion"]

        presentacion = presentaciones.get(id_presentacion)

        if not presentacion:
            presentacion = db.query(
                PresentacionProducto
            ).filter(
                PresentacionProducto.id_presentacion
                == id_presentacion,
                PresentacionProducto.activo == True
            ).first()

            if not presentacion:
                raise HTTPException(
                    status_code=404,
                    detail="Una presentación del carrito ya no existe"
                )

            presentaciones[id_presentacion] = presentacion

        clave = (
            presentacion.id_producto,
            item["id_almacen"]
        )

        if clave not in existencias:
            existencias[clave] = obtener_stock_almacen(
                db,
                presentacion.id_producto,
                item["id_almacen"]
            )

        simular_consumo_presentacion(
            existencias[clave],
            presentacion,
            item["cantidad"]
        )


# =========================================================
# INVENTARIO: DESCUENTO REAL Y MOVIMIENTOS
# =========================================================

def registrar_movimiento_pos(
    db: Session,
    id_producto: int,
    id_presentacion: int,
    tipo: str,
    cantidad: int,
    cantidad_presentacion: int,
    factor_conversion: int,
    tipo_stock: str,
    id_usuario: int,
    motivo: str,
    id_almacen_origen: Optional[int] = None
) -> None:
    movimiento = MovimientoInventario(
        id_producto=id_producto,
        id_presentacion=id_presentacion,
        tipo=tipo,
        cantidad=cantidad,
        cantidad_presentacion=cantidad_presentacion,
        factor_conversion=factor_conversion,
        tipo_stock=tipo_stock,
        id_almacen_origen=id_almacen_origen,
        id_usuario=id_usuario,
        motivo=motivo,
        fecha=ahora_utc()
    )

    db.add(movimiento)


def descontar_presentacion(
    db: Session,
    item: dict,
    id_usuario: int,
    motivo: str
) -> None:
    """
    Descuenta una línea del carrito.

    La fila de inventario del producto se bloquea para evitar
    que dos operaciones simultáneas consuman el mismo stock.
    """

    id_producto = item["id_producto"]
    id_presentacion = item["id_presentacion"]
    id_almacen = item["id_almacen"]
    cantidad = item["cantidad"]

    presentacion = db.query(
        PresentacionProducto
    ).filter(
        PresentacionProducto.id_presentacion == id_presentacion,
        PresentacionProducto.id_producto == id_producto,
        PresentacionProducto.activo == True
    ).first()

    if not presentacion:
        raise HTTPException(
            status_code=400,
            detail=f"La presentación {id_presentacion} ya no está disponible"
        )

    stock = obtener_stock_almacen(
        db,
        id_producto,
        id_almacen,
        bloquear=True
    )

    inventario = stock["inventario"]
    factor = presentacion.cantidad_base

    # -----------------------------------------------------
    # VENTA DE UNIDAD BASE
    # -----------------------------------------------------

    if factor == 1:
        while inventario.stock < cantidad:
            paquetes = [
                item_sellado
                for item_sellado in stock["selladas"].values()
                if item_sellado["cantidad"] > 0
                and item_sellado["factor"] > 1
            ]

            if not paquetes:
                raise HTTPException(
                    status_code=400,
                    detail=f"Stock insuficiente para {item['nombre']}"
                )

            paquete = min(
                paquetes,
                key=lambda item_sellado: item_sellado["factor"]
            )

            existencia = paquete["existencia"]
            presentacion_paquete = paquete["presentacion"]
            factor_paquete = paquete["factor"]

            existencia.cantidad_sellada -= 1
            paquete["cantidad"] -= 1

            inventario.stock += factor_paquete

            # Registrar apertura del paquete.
            registrar_movimiento_pos(
                db=db,
                id_producto=id_producto,
                id_presentacion=presentacion_paquete.id_presentacion,
                tipo="apertura",
                cantidad=factor_paquete,
                cantidad_presentacion=1,
                factor_conversion=factor_paquete,
                tipo_stock="conversion",
                id_usuario=id_usuario,
                motivo=f"Apertura automática. {motivo}",
                id_almacen_origen=id_almacen
            )

        inventario.stock -= cantidad

        registrar_movimiento_pos(
            db=db,
            id_producto=id_producto,
            id_presentacion=id_presentacion,
            tipo="salida",
            cantidad=cantidad,
            cantidad_presentacion=cantidad,
            factor_conversion=1,
            tipo_stock="suelto",
            id_usuario=id_usuario,
            motivo=motivo,
            id_almacen_origen=id_almacen
        )

        return

    # -----------------------------------------------------
    # VENTA DE PRESENTACIÓN SELLADA
    # -----------------------------------------------------

    existencia = stock["selladas"].get(id_presentacion)

    cantidad_sellada = (
        existencia["cantidad"]
        if existencia
        else 0
    )

    consumir_selladas = min(cantidad, cantidad_sellada)

    if existencia and consumir_selladas > 0:
        existencia["existencia"].cantidad_sellada -= consumir_selladas
        existencia["cantidad"] -= consumir_selladas

        registrar_movimiento_pos(
            db=db,
            id_producto=id_producto,
            id_presentacion=id_presentacion,
            tipo="salida",
            cantidad=consumir_selladas * factor,
            cantidad_presentacion=consumir_selladas,
            factor_conversion=factor,
            tipo_stock="sellado",
            id_usuario=id_usuario,
            motivo=motivo,
            id_almacen_origen=id_almacen
        )

    restantes = cantidad - consumir_selladas

    if restantes > 0:
        unidades_necesarias = restantes * factor

        if inventario.stock < unidades_necesarias:
            raise HTTPException(
                status_code=400,
                detail=f"Stock insuficiente para {item['nombre']}"
            )

        inventario.stock -= unidades_necesarias

        registrar_movimiento_pos(
            db=db,
            id_producto=id_producto,
            id_presentacion=id_presentacion,
            tipo="salida",
            cantidad=unidades_necesarias,
            cantidad_presentacion=restantes,
            factor_conversion=factor,
            tipo_stock="suelto",
            id_usuario=id_usuario,
            motivo=motivo,
            id_almacen_origen=id_almacen
        )


def descontar_stock_carrito(
    db: Session,
    productos: list,
    id_usuario: int,
    motivo: str
) -> None:
    for item in productos:
        descontar_presentacion(
            db=db,
            item=item,
            id_usuario=id_usuario,
            motivo=motivo
        )


# =========================================================
# OBTENER ESTADO DE MESA
# =========================================================

@router.get("/mesas/{id_mesa}")
def obtener_mesa(id_mesa: int):
    key = f"pos:mesa:{id_mesa}"
    data = redis_pos.get(key)

    if not data:
        return crear_mesa(id_mesa)

    return completar_mesa(json.loads(data))


# =========================================================
# LISTAR MESAS
# =========================================================

@router.get("/mesas")
def listar_mesas():
    mesas = []
    cursor = 0

    while True:
        cursor, keys = redis_pos.scan(
            cursor,
            match="pos:mesa:*",
            count=50
        )

        for key in keys:
            id_mesa = int(key.split(":")[-1])

            data = redis_pos.get(key)

            if not data:
                continue

            mesa = json.loads(data)

            mesas.append({
                "id_mesa": id_mesa,
                "estado": mesa.get("estado", "abierta"),
                "total": mesa.get("total", 0),
                "cantidad_items": sum(
                    p.get("cantidad", 0)
                    for p in mesa.get("productos", [])
                )
            })

        if cursor == 0:
            break

    mesas.sort(key=lambda mesa: mesa["id_mesa"])

    return mesas


# =========================================================
# AGREGAR PRODUCTO A MESA
# =========================================================

@router.post("/mesas/{id_mesa}/agregar")
def agregar_producto(
    id_mesa: int,
    data: POSAgregarProducto,
    db: Session = Depends(get_db)
):
    if data.cantidad <= 0:
        raise HTTPException(
            status_code=400,
            detail="La cantidad debe ser mayor que cero"
        )

    presentacion = db.query(
        PresentacionProducto
    ).join(
        Producto,
        Producto.id_producto == PresentacionProducto.id_producto
    ).filter(
        PresentacionProducto.codigo_barras == data.codigo_barras,
        PresentacionProducto.activo == True,
        PresentacionProducto.permite_venta == True,
        Producto.activo == True
    ).first()

    if not presentacion:
        raise HTTPException(
            status_code=404,
            detail="No se encontró una presentación activa con ese código de barras"
        )

    id_almacen = data.id_almacen or ID_VITRINA

    key, mesa = obtener_mesa_redis(id_mesa)

    validar_mesa_abierta(mesa)

    producto = presentacion.producto

    nuevos_productos = list(mesa["productos"])

    existente = next(
        (
            item
            for item in nuevos_productos
            if item["id_presentacion"] == presentacion.id_presentacion
            and item["id_almacen"] == id_almacen
        ),
        None
    )

    if existente:
        existente["cantidad"] += data.cantidad
        existente["subtotal"] = (
            existente["cantidad"] * existente["precio_unitario"]
        )
    else:
        nuevos_productos.append({
            "id_producto": producto.id_producto,
            "id_presentacion": presentacion.id_presentacion,
            "nombre": producto.nombre,
            "nombre_presentacion": presentacion.nombre,
            "cantidad_base": presentacion.cantidad_base,
            "codigo_barras": presentacion.codigo_barras,
            "precio_unitario": float(presentacion.precio_venta),
            "imagen": presentacion.imagen,
            "cantidad": data.cantidad,
            "subtotal": (
                float(presentacion.precio_venta) * data.cantidad
            ),
            "id_almacen": id_almacen
        })

    validar_carrito(db, nuevos_productos)

    mesa["productos"] = nuevos_productos

    guardar_mesa_redis(key, mesa)

    return mesa


# =========================================================
# AGREGAR RECARGA
# =========================================================

@router.post("/mesas/{id_mesa}/recarga")
def agregar_recarga(
    id_mesa: int,
    data: POSAgregarDistinto
):
    valor = obtener_decimal(data.valor)

    if valor <= 0:
        raise HTTPException(
            status_code=400,
            detail="El valor de la recarga debe ser mayor que cero"
        )

    key, mesa = obtener_mesa_redis(id_mesa)

    validar_mesa_abierta(mesa)

    mesa["recargas"].append({
        "id_recarga": mesa["seq_recarga"],
        "valor": float(valor),
        "descripcion": data.descripcion
    })

    mesa["seq_recarga"] += 1

    guardar_mesa_redis(key, mesa)

    return mesa


# =========================================================
# AGREGAR CHANCE
# =========================================================

@router.post("/mesas/{id_mesa}/chance")
def agregar_chance(
    id_mesa: int,
    data: POSAgregarDistinto
):
    valor = obtener_decimal(data.valor)

    if valor <= 0:
        raise HTTPException(
            status_code=400,
            detail="El valor del chance debe ser mayor que cero"
        )

    key, mesa = obtener_mesa_redis(id_mesa)

    validar_mesa_abierta(mesa)

    mesa["chance"].append({
        "id_chance": mesa["seq_chance"],
        "valor": float(valor),
        "descripcion": data.descripcion
    })

    mesa["seq_chance"] += 1

    guardar_mesa_redis(key, mesa)

    return mesa


# =========================================================
# AGREGAR ADICIONAL
# =========================================================

@router.post("/mesas/{id_mesa}/adicional")
def agregar_adicional(
    id_mesa: int,
    data: POSAgregarAdicional
):
    """
    Concepto que no es producto y no genera inventario (p. ej. una
    botella rota). Pertenece a la caja Principal.
    """
    valor = obtener_decimal(data.valor)

    if valor <= 0:
        raise HTTPException(
            status_code=400,
            detail="El valor del adicional debe ser mayor que cero"
        )

    descripcion = data.descripcion.strip()

    if not descripcion:
        raise HTTPException(
            status_code=400,
            detail="El adicional requiere una descripción"
        )

    key, mesa = obtener_mesa_redis(id_mesa)

    validar_mesa_abierta(mesa)

    mesa["adicionales"].append({
        "id_adicional": mesa["seq_adicional"],
        "descripcion": descripcion,
        "valor": float(valor)
    })

    mesa["seq_adicional"] += 1

    guardar_mesa_redis(key, mesa)

    return mesa


# =========================================================
# EDITAR RECARGA O CHANCE
# =========================================================

@router.put("/mesas/{id_mesa}/editar-distinto")
def editar_recarga_o_chance(
    id_mesa: int,
    data: POSEditarDistinto
):
    key = f"pos:mesa:{id_mesa}"
    mesa_data = redis_pos.get(key)

    if not mesa_data:
        raise HTTPException(
            status_code=404,
            detail="Mesa no encontrada"
        )

    mesa = completar_mesa(json.loads(mesa_data))

    validar_mesa_abierta(mesa)

    if data.tipo == "recarga":
        lista = mesa["recargas"]
        id_buscar = data.id_recarga
        campo_id = "id_recarga"
    elif data.tipo == "chance":
        lista = mesa["chance"]
        id_buscar = data.id_chance
        campo_id = "id_chance"
    else:
        lista = mesa["adicionales"]
        id_buscar = data.id_adicional
        campo_id = "id_adicional"

    if id_buscar is None:
        raise HTTPException(
            status_code=400,
            detail=f"Debe enviar {campo_id}"
        )

    item = next(
        (
            elemento
            for elemento in lista
            if elemento[campo_id] == id_buscar
        ),
        None
    )

    if not item:
        raise HTTPException(
            status_code=404,
            detail=f"{data.tipo.capitalize()} no encontrada"
        )

    valor = obtener_decimal(data.valor)

    if valor <= 0:
        lista.remove(item)
    else:
        item["valor"] = float(valor)

        if data.descripcion is not None:
            descripcion = data.descripcion.strip()

            if data.tipo == "adicional" and not descripcion:
                raise HTTPException(
                    status_code=400,
                    detail="El adicional requiere una descripción"
                )

            item["descripcion"] = descripcion or None

    guardar_mesa_redis(key, mesa)

    return mesa


# =========================================================
# EDITAR PRODUCTO DEL CARRITO
# =========================================================

@router.put("/mesas/{id_mesa}/editar")
def editar_producto(
    id_mesa: int,
    data: POSEditarProducto,
    db: Session = Depends(get_db)
):
    key = f"pos:mesa:{id_mesa}"
    mesa_data = redis_pos.get(key)

    if not mesa_data:
        raise HTTPException(
            status_code=404,
            detail="Mesa no encontrada"
        )

    mesa = completar_mesa(json.loads(mesa_data))

    validar_mesa_abierta(mesa)

    if data.cantidad < 0:
        raise HTTPException(
            status_code=400,
            detail="La cantidad no puede ser negativa"
        )

    nuevos_productos = []
    producto_encontrado = False

    for item in mesa["productos"]:
        if item["id_presentacion"] != data.id_presentacion:
            nuevos_productos.append(item)
            continue

        producto_encontrado = True

        if data.cantidad == 0:
            continue

        id_almacen = (
            data.id_almacen
            if data.id_almacen is not None
            else item["id_almacen"]
        )

        item["cantidad"] = data.cantidad
        item["id_almacen"] = id_almacen
        item["subtotal"] = (
            data.cantidad * item["precio_unitario"]
        )

        nuevos_productos.append(item)

    if not producto_encontrado:
        raise HTTPException(
            status_code=404,
            detail="La presentación no existe en la mesa"
        )

    validar_carrito(db, nuevos_productos)

    mesa["productos"] = nuevos_productos

    guardar_mesa_redis(key, mesa)

    return mesa


# =========================================================
# CERRAR MESA
# =========================================================

@router.post(
    "/mesas/{id_mesa}/cerrar",
    response_model=POSCerrarMesaResponse
)
def cerrar_mesa(
    id_mesa: int,
    data: POSCerrarMesa,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    """
    Cierra la mesa como venta, deuda o cancelación.

    Venta (REGLAS.md §8): total general; cada concepto a su caja;
    pagos por método con la regla F1 de vueltas y validación de
    efectivo F2.
    Deuda (REGLAS.md §9): total y saldo; conceptos conservados;
    transferencias contables de Principal a Recargas y Chance.
    """
    key = f"pos:mesa:{id_mesa}"
    mesa_data = redis_pos.get(key)

    if not mesa_data:
        raise HTTPException(
            status_code=404,
            detail="Mesa no existe"
        )

    mesa = completar_mesa(json.loads(mesa_data))

    validar_mesa_abierta(mesa)

    # Persistir el token si la mesa no lo tenía, para que un reintento
    # use la misma clave de operación.
    if "token" not in json.loads(mesa_data):
        guardar_mesa_redis(key, mesa)

    fecha_cierre = ahora_utc()
    totales = cobros_service.calcular_totales_mesa(mesa)

    cajas_respuesta = {
        "productos": float(totales.productos),
        "adicionales": float(totales.adicionales),
        "recargas": float(totales.recargas),
        "chance": float(totales.chance)
    }

    # -----------------------------------------------------
    # CANCELAR MESA
    # -----------------------------------------------------

    if data.tipo == "cancelada":
        redis_pos.delete(key)

        return POSCerrarMesaResponse(
            id_mesa=id_mesa,
            tipo="cancelada",
            id_registro=0,
            total=0,
            cajas={concepto: 0 for concepto in cajas_respuesta},
            caja_afectada=None,
            fecha=fecha_cierre,
            vueltas=0
        )

    try:
        # Validar inventario antes de iniciar el cierre.
        validar_carrito(db, mesa["productos"])

        # -------------------------------------------------
        # CERRAR COMO VENTA
        # -------------------------------------------------

        if data.tipo == "venta":
            pagos = [
                PagoRecibido(
                    id_metodo=pago.id_metodo,
                    monto=obtener_decimal(pago.monto)
                )
                for pago in (data.pagos or [])
            ]

            resultado = cobros_service.registrar_venta(
                db,
                mesa=mesa,
                pagos=pagos,
                id_usuario=current_user.id_usuario,
                observaciones=data.observaciones,
                descontar_inventario=descontar_stock_carrito
            )

            venta = resultado.venta

            registrar_log(
                db=db,
                id_usuario=current_user.id_usuario,
                accion="Venta POS",
                descripcion=(
                    f"Venta POS {venta.id_venta}. "
                    f"Total: ${totales.general}. "
                    f"Productos: ${totales.productos}. "
                    f"Adicionales: ${totales.adicionales}. "
                    f"Recargas: ${totales.recargas}. "
                    f"Chance: ${totales.chance}."
                ),
                tabla="ventas",
                commit=False
            )

            # Un único commit: venta, detalles, conceptos, pagos,
            # inventario, libro mayor, cajas y log.
            db.commit()

            redis_pos.delete(key)

            return POSCerrarMesaResponse(
                id_mesa=id_mesa,
                tipo="venta",
                id_registro=venta.id_venta,
                total=float(totales.general),
                caja_afectada=None,
                fecha=fecha_cierre,
                cajas=cajas_respuesta,
                total_recibido=float(resultado.total_recibido),
                vueltas=float(resultado.vueltas)
            )

        # -------------------------------------------------
        # CERRAR COMO DEUDA
        # -------------------------------------------------

        if data.tipo == "deuda":
            if not data.id_usuario_deuda:
                raise HTTPException(
                    status_code=400,
                    detail="Debe asignar un usuario a la deuda"
                )

            usuario_deuda = db.query(Usuario).filter(
                Usuario.id_usuario == data.id_usuario_deuda,
                Usuario.activo == True
            ).first()

            if not usuario_deuda:
                raise HTTPException(
                    status_code=404,
                    detail="El usuario asignado a la deuda no existe o está inactivo"
                )

            resultado = cobros_service.registrar_deuda(
                db,
                mesa=mesa,
                id_cliente=usuario_deuda.id_usuario,
                id_usuario=current_user.id_usuario,
                observaciones=data.observaciones,
                descontar_inventario=descontar_stock_carrito
            )

            deuda = resultado.deuda

            registrar_log(
                db=db,
                id_usuario=current_user.id_usuario,
                accion="Crear deuda",
                descripcion=(
                    f"Deuda POS {deuda.id_deuda}. "
                    f"Cliente: {usuario_deuda.nombre}. "
                    f"Total: ${totales.general}. "
                    f"Recargas: ${totales.recargas}. "
                    f"Chance: ${totales.chance}."
                ),
                tabla="deudas",
                commit=False
            )

            db.commit()

            redis_pos.delete(key)

            return POSCerrarMesaResponse(
                id_mesa=id_mesa,
                tipo="deuda",
                id_registro=deuda.id_deuda,
                total=float(totales.general),
                caja_afectada=None,
                cajas=cajas_respuesta,
                fecha=fecha_cierre,
                vueltas=0
            )

        raise HTTPException(
            status_code=400,
            detail="Tipo de cierre inválido"
        )

    except IntegrityError:
        # Otro cierre simultáneo de la misma mesa ganó la carrera
        # (clave_operacion única).
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Esta mesa ya fue cerrada anteriormente"
        )

    except Exception:
        db.rollback()
        raise


# =========================================================
# LISTAR MÉTODOS DE PAGO
# =========================================================

@router.get(
    "/metodos-pago",
    response_model=list[MetodoPagoResponse]
)
def listar_metodos_pago(
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    if current_user.rol not in [1, 2]:
        raise HTTPException(
            status_code=403,
            detail="No autorizado para ver los métodos de pago"
        )

    return db.query(MetodoPago).all()
