
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from contextlib import contextmanager
from decimal import Decimal, InvalidOperation
from typing import Optional
import copy
import functools
import json
import os
import uuid

from app.database import get_db
from app.core import sincronizacion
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
    POSEditarDistinto,
    POSRegistrarRonda,
    POSApodoMesa,
    POSAbonoMesa,
    POSAbonoMesaResponse
)

from app.services import cobros_service, inventario_service
from app.services.pagos_service import PagoRecibido

from app.models.productos import Producto
from app.models.presentaciones_producto import PresentacionProducto
from app.models.metodos_pago import MetodoPago
from app.models.inventario import Inventario
from app.models.usuarios import Usuario
from app.models.ventas import Venta


router = APIRouter(
    prefix="/api/pos",
    tags=["POS"]
)


TTL_MESA = int(os.getenv("REDIS_TTL_MESA", 86400))

ID_VITRINA = 2

# La mesa rápida (cobro inmediato en mostrador) es independiente del
# sistema de mesas: no usa rondas ni apodo.
MESA_RAPIDA_ID = 100

# Segundos que se espera el bloqueo de una mesa antes de rechazar.
ESPERA_BLOQUEO_MESA = 10


# =========================================================
# FUNCIONES GENERALES
# =========================================================

def crear_mesa(id_mesa: int) -> dict:
    ahora = ahora_utc().isoformat()
    return {
        "id_mesa": id_mesa,
        # Identificador único de la mesa: la venta o deuda lo guarda
        # como clave_operacion para que no se registre dos veces.
        "token": uuid.uuid4().hex,
        "estado": "abierta",
        "apodo": None,
        # Apertura y última modificación (UTC, ISO 8601).
        "fecha_creacion": ahora,
        "ultima_actividad": ahora,
        # Historial de pedidos de la mesa. Es solo informativo: lo que se
        # cobra al cerrar es 'productos' (carrito consolidado).
        "rondas": [],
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
    mesa.setdefault("apodo", None)
    mesa.setdefault("fecha_creacion", ahora_utc().isoformat())
    mesa.setdefault("ultima_actividad", mesa["fecha_creacion"])
    mesa.setdefault("rondas", [])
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
    mesa["ultima_actividad"] = ahora_utc().isoformat()

    redis_pos.setex(
        key,
        TTL_MESA,
        json.dumps(mesa, ensure_ascii=False)
    )
    # Las mesas no pasan por MySQL: se avisa aquí a los demás dispositivos.
    sincronizacion.notificar_dominios([sincronizacion.DOMINIO_POS])


def borrar_mesa_redis(key: str) -> None:
    redis_pos.delete(key)
    sincronizacion.notificar_dominios([sincronizacion.DOMINIO_POS])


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


@contextmanager
def bloquear_mesa(id_mesa: int):
    """
    Bloqueo en Redis por mesa: dos dispositivos (POS y celular del
    mesero) no pueden leer y reescribir la misma mesa a la vez, y una
    ronda no puede perderse mientras la mesa se está cerrando.
    """
    bloqueo = redis_pos.lock(
        f"pos:bloqueo:mesa:{id_mesa}",
        timeout=60,
        blocking_timeout=ESPERA_BLOQUEO_MESA
    )

    if not bloqueo.acquire():
        raise HTTPException(
            status_code=409,
            detail="La mesa se está modificando desde otro dispositivo. Intenta de nuevo."
        )

    try:
        yield
    finally:
        try:
            bloqueo.release()
        except Exception:
            # El bloqueo expiró; no hay nada que liberar.
            pass


def con_bloqueo_mesa(funcion):
    """Ejecuta el endpoint con la mesa (parámetro id_mesa) bloqueada."""
    @functools.wraps(funcion)
    def envoltura(*args, **kwargs):
        with bloquear_mesa(kwargs["id_mesa"]):
            return funcion(*args, **kwargs)

    return envoltura


def validar_mesa_normal(id_mesa: int) -> None:
    if id_mesa == MESA_RAPIDA_ID:
        raise HTTPException(
            status_code=400,
            detail="La mesa rápida no usa rondas ni apodo"
        )


def mesa_ocupada(mesa: dict) -> bool:
    """Ocupada: tiene apodo, rondas, productos o conceptos."""
    return bool(
        mesa.get("apodo")
        or mesa.get("rondas")
        or mesa.get("productos")
        or mesa.get("recargas")
        or mesa.get("chance")
        or mesa.get("adicionales")
    )


def resumen_mesa(id_mesa: int, mesa: dict) -> dict:
    rondas = mesa.get("rondas", [])
    return {
        "id_mesa": id_mesa,
        "apodo": mesa.get("apodo"),
        "estado": mesa.get("estado", "abierta"),
        "es_rapida": id_mesa == MESA_RAPIDA_ID,
        "ocupada": mesa_ocupada(mesa),
        "total": mesa.get("total", 0),
        "cantidad_items": sum(
            p.get("cantidad", 0)
            for p in mesa.get("productos", [])
        ),
        "cantidad_rondas": len(rondas),
        "fecha_creacion": mesa.get("fecha_creacion"),
        "ultima_actividad": mesa.get("ultima_actividad") or mesa.get("fecha_creacion"),
        "ultima_ronda": rondas[-1]["created_at"] if rondas else None,
        "total_abonado": sum(a.get("total", 0) for a in mesa.get("abonos", [])),
    }


def consulta_presentaciones_vendibles(db: Session):
    return db.query(
        PresentacionProducto
    ).join(
        Producto,
        Producto.id_producto == PresentacionProducto.id_producto
    ).filter(
        PresentacionProducto.activo == True,
        PresentacionProducto.permite_venta == True,
        Producto.activo == True
    )


def item_desde_presentacion(
    presentacion: PresentacionProducto,
    cantidad: int,
    id_almacen: int
) -> dict:
    """Línea de carrito con el precio vigente de la presentación."""
    producto = presentacion.producto
    precio = float(presentacion.precio_venta)

    return {
        "id_producto": producto.id_producto,
        "id_presentacion": presentacion.id_presentacion,
        "nombre": producto.nombre,
        "nombre_presentacion": presentacion.nombre,
        "cantidad_base": presentacion.cantidad_base,
        "codigo_barras": presentacion.codigo_barras,
        "precio_unitario": precio,
        "imagen": presentacion.imagen,
        "cantidad": cantidad,
        "subtotal": precio * cantidad,
        "id_almacen": id_almacen
    }


def sumar_al_carrito(productos: list, item: dict) -> None:
    """
    Suma la línea al carrito: si la presentación ya está en el mismo
    almacén se aumenta la cantidad (conservando su precio capturado).
    """
    existente = next(
        (
            actual
            for actual in productos
            if actual["id_presentacion"] == item["id_presentacion"]
            and actual["id_almacen"] == item["id_almacen"]
        ),
        None
    )

    if existente:
        existente["cantidad"] += item["cantidad"]
        existente["subtotal"] = (
            existente["cantidad"] * existente["precio_unitario"]
        )
    else:
        productos.append(dict(item))


def validar_mesa_abierta(mesa: dict) -> None:
    if mesa.get("estado") == "cerrada":
        raise HTTPException(
            status_code=400,
            detail="La mesa ya está cerrada"
        )


# =========================================================
# INVENTARIO (REGLAS.md §5, services/inventario_service.py)
# =========================================================
# - Solo se abren solas las presentaciones con apertura_automatica.
# - Una presentación sellada solo se completa con sueltas si tiene
#   permite_armar_con_sueltas.

def _agrupar_por_inventario(productos: list) -> dict:
    grupos = {}
    for item in productos:
        clave = (item["id_producto"], item["id_almacen"])
        grupos.setdefault(clave, []).append(item)
    return grupos


def _presentacion_del_item(existencias, item) -> PresentacionProducto:
    presentacion = existencias.presentaciones.get(item["id_presentacion"])

    if not presentacion or not presentacion.activo:
        raise HTTPException(
            status_code=404,
            detail="Una presentación del carrito ya no existe o está inactiva"
        )

    return presentacion


def validar_carrito(
    db: Session,
    productos: list
) -> None:
    """
    Comprueba el inventario considerando todos los productos de la mesa
    (sin modificar la base): dos presentaciones del mismo producto no
    pueden reservar más unidades de las disponibles.
    """
    for (id_producto, id_almacen), items in _agrupar_por_inventario(productos).items():
        inventario = db.query(Inventario).filter(
            Inventario.id_producto == id_producto,
            Inventario.id_almacen == id_almacen
        ).first()

        if not inventario:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"No existe inventario para el producto "
                    f"{id_producto} en el almacén {id_almacen}"
                )
            )

        existencias = inventario_service.cargar_existencias(db, inventario, id_producto)

        for item in items:
            inventario_service.consumir(
                existencias,
                _presentacion_del_item(existencias, item),
                item["cantidad"]
            )


def descontar_stock_carrito(
    db: Session,
    productos: list,
    id_usuario: int,
    motivo: str
) -> None:
    """Descuenta el stock de la mesa con las filas de inventario bloqueadas."""
    for (id_producto, id_almacen), items in _agrupar_por_inventario(productos).items():
        inventario = inventario_service.bloquear_inventario(db, id_producto, id_almacen)

        if not inventario:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"No existe inventario para el producto "
                    f"{id_producto} en el almacén {id_almacen}"
                )
            )

        existencias = inventario_service.cargar_existencias(db, inventario, id_producto)

        for item in items:
            inventario_service.consumir(
                existencias,
                _presentacion_del_item(existencias, item),
                item["cantidad"]
            )

        inventario_service.aplicar(
            db,
            inventario,
            existencias,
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

            mesas.append(resumen_mesa(id_mesa, json.loads(data)))

        if cursor == 0:
            break

    mesas.sort(key=lambda mesa: mesa["id_mesa"])

    return mesas


# =========================================================
# AGREGAR PRODUCTO A MESA
# =========================================================

@router.post("/mesas/{id_mesa}/agregar")
@con_bloqueo_mesa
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

    consulta = consulta_presentaciones_vendibles(db)

    if data.id_presentacion:
        presentacion = consulta.filter(
            PresentacionProducto.id_presentacion == data.id_presentacion
        ).first()
        mensaje = "La presentación no existe, está inactiva o no se vende"
    else:
        presentacion = consulta.filter(
            PresentacionProducto.codigo_barras == data.codigo_barras.strip()
        ).first()
        mensaje = "No se encontró una presentación activa con ese código de barras"

    if not presentacion:
        raise HTTPException(status_code=404, detail=mensaje)

    id_almacen = data.id_almacen or ID_VITRINA

    key, mesa = obtener_mesa_redis(id_mesa)

    validar_mesa_abierta(mesa)

    nuevos_productos = copy.deepcopy(mesa["productos"])

    sumar_al_carrito(
        nuevos_productos,
        item_desde_presentacion(presentacion, data.cantidad, id_almacen)
    )

    validar_carrito(db, nuevos_productos)

    mesa["productos"] = nuevos_productos

    guardar_mesa_redis(key, mesa)

    return mesa


# =========================================================
# AGREGAR RECARGA
# =========================================================

@router.post("/mesas/{id_mesa}/recarga")
@con_bloqueo_mesa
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
@con_bloqueo_mesa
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
@con_bloqueo_mesa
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
@con_bloqueo_mesa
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
@con_bloqueo_mesa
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
# APODO DE LA MESA
# =========================================================

@router.put("/mesas/{id_mesa}/apodo")
@con_bloqueo_mesa
def asignar_apodo(
    id_mesa: int,
    data: POSApodoMesa
):
    """
    Nombre libre de la mesa mientras está abierta (p. ej. "Don Pedro").
    Se pierde al cerrar la mesa. Vacío quita el apodo.
    """
    validar_mesa_normal(id_mesa)

    key, mesa = obtener_mesa_redis(id_mesa)

    validar_mesa_abierta(mesa)

    mesa["apodo"] = (data.apodo or "").strip() or None

    guardar_mesa_redis(key, mesa)

    return mesa


# =========================================================
# REGISTRAR RONDA
# =========================================================

@router.post("/mesas/{id_mesa}/rondas")
@con_bloqueo_mesa
def registrar_ronda(
    id_mesa: int,
    data: POSRegistrarRonda,
    db: Session = Depends(get_db)
):
    """
    Registra un pedido (ronda) de la mesa.

    - La ronda se guarda como copia independiente en el historial.
    - Sus productos se suman una sola vez al carrito consolidado, que es
      lo único que usa el cierre: la ronda no genera venta ni descuenta
      inventario por sí sola, y no se cuenta dos veces al cerrar.
    - Sus adicionales (p. ej. tintos) se agregan una sola vez a la lista de
      adicionales de la mesa, con su valor total (precio × cantidad).
    - Con la misma 'clave' (reintento del cliente) no se registra de nuevo.
    """
    validar_mesa_normal(id_mesa)

    key, mesa = obtener_mesa_redis(id_mesa)

    validar_mesa_abierta(mesa)

    if data.clave and any(
        ronda.get("clave") == data.clave
        for ronda in mesa["rondas"]
    ):
        return mesa

    # Agrupar líneas repetidas de la misma presentación y almacén.
    cantidades = {}
    for linea in data.productos:
        clave_linea = (linea.id_presentacion, linea.id_almacen or ID_VITRINA)
        cantidades[clave_linea] = cantidades.get(clave_linea, 0) + linea.cantidad

    ids = {id_presentacion for id_presentacion, _ in cantidades}

    presentaciones = {
        presentacion.id_presentacion: presentacion
        for presentacion in consulta_presentaciones_vendibles(db).filter(
            PresentacionProducto.id_presentacion.in_(ids)
        ).all()
    } if ids else {}

    faltantes = ids - presentaciones.keys()
    if faltantes:
        raise HTTPException(
            status_code=404,
            detail=(
                "Una presentación de la ronda no existe, está inactiva "
                "o no se vende"
            )
        )

    productos_ronda = [
        item_desde_presentacion(presentaciones[id_presentacion], cantidad, id_almacen)
        for (id_presentacion, id_almacen), cantidad in cantidades.items()
    ]

    nuevos_productos = copy.deepcopy(mesa["productos"])
    for item in productos_ronda:
        sumar_al_carrito(nuevos_productos, item)

    if nuevos_productos != mesa["productos"]:
        validar_carrito(db, nuevos_productos)

    # Adicionales de la ronda (p. ej. 3 tintos): cada uno entra a la cuenta
    # como un adicional normal de la caja Principal, con el valor total.
    numero = len(mesa["rondas"]) + 1
    adicionales_ronda = []
    for adicional in data.adicionales:
        descripcion = adicional.descripcion.strip()
        if not descripcion:
            raise HTTPException(
                status_code=400,
                detail="Cada adicional de la ronda requiere una descripción"
            )
        valor_unitario = obtener_decimal(adicional.valor_unitario).quantize(Decimal("0.01"))
        adicionales_ronda.append({
            "descripcion": descripcion,
            "cantidad": adicional.cantidad,
            "valor_unitario": float(valor_unitario),
            "subtotal": float(valor_unitario * adicional.cantidad)
        })

    mesa["productos"] = nuevos_productos

    for adicional in adicionales_ronda:
        mesa["adicionales"].append({
            "id_adicional": mesa["seq_adicional"],
            "descripcion": (
                f"{adicional['cantidad']} × {adicional['descripcion']}"
                if adicional["cantidad"] > 1
                else adicional["descripcion"]
            ),
            "valor": adicional["subtotal"],
            "ronda": numero
        })
        mesa["seq_adicional"] += 1

    mesa["rondas"].append({
        "id_ronda": uuid.uuid4().hex,
        "numero": numero,
        "clave": data.clave,
        "created_at": ahora_utc().isoformat(),
        "productos": productos_ronda,
        "adicionales": adicionales_ronda,
        "cantidad_items": (
            sum(item["cantidad"] for item in productos_ronda)
            + sum(item["cantidad"] for item in adicionales_ronda)
        ),
        "total": (
            sum(item["subtotal"] for item in productos_ronda)
            + sum(item["subtotal"] for item in adicionales_ronda)
        )
    })

    guardar_mesa_redis(key, mesa)

    return mesa


# =========================================================
# CERRAR MESA
# =========================================================

@router.post(
    "/mesas/{id_mesa}/cerrar",
    response_model=POSCerrarMesaResponse
)
@con_bloqueo_mesa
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
        borrar_mesa_redis(key)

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

            borrar_mesa_redis(key)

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

            borrar_mesa_redis(key)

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
# ABONO PARCIAL DE UNA MESA
# =========================================================

CONCEPTOS_MESA = (
    ("recargas", "id_recarga"),
    ("chance", "id_chance"),
    ("adicionales", "id_adicional"),
)


def separar_abono(mesa: dict, data: POSAbonoMesa) -> tuple[dict, dict]:
    """
    Divide la mesa en lo que se cobra ahora (con la misma estructura de
    una mesa, para usar el mismo registro de venta) y lo que queda.
    """
    restante = copy.deepcopy(mesa)
    parte = {
        "id_mesa": mesa["id_mesa"],
        "productos": [],
        "recargas": [],
        "chance": [],
        "adicionales": [],
    }

    pedidos = {}
    for item in data.productos:
        clave = (item.id_presentacion, item.id_almacen)
        pedidos[clave] = pedidos.get(clave, 0) + item.cantidad

    for (id_presentacion, id_almacen), cantidad in pedidos.items():
        linea = next(
            (
                p for p in restante["productos"]
                if p["id_presentacion"] == id_presentacion
                and p["id_almacen"] == id_almacen
            ),
            None
        )

        if not linea:
            raise HTTPException(
                status_code=400,
                detail="Un producto elegido ya no está en la mesa. Actualiza la mesa e intenta de nuevo."
            )

        if cantidad > linea["cantidad"]:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"En la mesa solo hay {linea['cantidad']} de "
                    f"{linea['nombre']} ({linea.get('nombre_presentacion', '')})"
                )
            )

        parte["productos"].append({
            **linea,
            "cantidad": cantidad,
            "subtotal": linea["precio_unitario"] * cantidad
        })

        linea["cantidad"] -= cantidad
        linea["subtotal"] = linea["precio_unitario"] * linea["cantidad"]

    restante["productos"] = [
        p for p in restante["productos"] if p["cantidad"] > 0
    ]

    for lista, campo in CONCEPTOS_MESA:
        ids = set(getattr(data, lista))
        if not ids:
            continue

        elegidos = [c for c in restante[lista] if c.get(campo) in ids]

        if len(elegidos) != len(ids):
            raise HTTPException(
                status_code=400,
                detail="Un concepto elegido ya no está en la mesa. Actualiza la mesa e intenta de nuevo."
            )

        parte[lista] = elegidos
        restante[lista] = [c for c in restante[lista] if c.get(campo) not in ids]

    return parte, restante


def mesa_sin_cobros(mesa: dict) -> bool:
    return not (
        mesa.get("productos")
        or mesa.get("recargas")
        or mesa.get("chance")
        or mesa.get("adicionales")
    )


@router.post(
    "/mesas/{id_mesa}/abonar",
    response_model=POSAbonoMesaResponse
)
@con_bloqueo_mesa
def abonar_mesa(
    id_mesa: int,
    data: POSAbonoMesa,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    """
    Abono parcial: lo elegido se registra como una venta normal (mismos
    pagos, vueltas, cajas e inventario que al cerrar la mesa) y sale de
    la mesa; lo demás sigue pendiente. Si no queda nada, la mesa se
    cierra.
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

    # Cada abono es una venta con su propia clave de operación.
    clave = f"abono:{data.clave_operacion}"

    if db.query(Venta.id_venta).filter(Venta.clave_operacion == clave).first():
        raise HTTPException(
            status_code=409,
            detail="Este abono ya fue registrado"
        )

    parte, restante = separar_abono(mesa, data)
    parte["token"] = clave

    fecha = ahora_utc()
    totales = cobros_service.calcular_totales_mesa(parte)

    try:
        validar_carrito(db, parte["productos"])

        resultado = cobros_service.registrar_venta(
            db,
            mesa=parte,
            pagos=[
                PagoRecibido(
                    id_metodo=pago.id_metodo,
                    monto=obtener_decimal(pago.monto)
                )
                for pago in data.pagos
            ],
            id_usuario=current_user.id_usuario,
            observaciones=data.observaciones or f"Abono de la mesa {id_mesa}",
            descontar_inventario=descontar_stock_carrito
        )

        venta = resultado.venta

        registrar_log(
            db=db,
            id_usuario=current_user.id_usuario,
            accion="Abono de mesa",
            descripcion=(
                f"Abono de la mesa {id_mesa}: venta {venta.id_venta}. "
                f"Total: ${totales.general}."
            ),
            tabla="ventas",
            commit=False
        )

        db.commit()

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Este abono ya fue registrado"
        )

    except Exception:
        db.rollback()
        raise

    # Historial de abonos de la mesa (informativo, como las rondas).
    restante.setdefault("abonos", []).append({
        "id_venta": venta.id_venta,
        "fecha": fecha.isoformat(),
        "total": float(totales.general),
        "productos": [
            {
                "id_presentacion": p["id_presentacion"],
                "id_almacen": p["id_almacen"],
                "nombre": p["nombre"],
                "nombre_presentacion": p.get("nombre_presentacion"),
                "cantidad": p["cantidad"],
                "subtotal": p["subtotal"],
            }
            for p in parte["productos"]
        ],
        "conceptos": [
            {"tipo": lista, "descripcion": c.get("descripcion"), "valor": c.get("valor", 0)}
            for lista, _ in CONCEPTOS_MESA
            for c in parte[lista]
        ],
    })

    mesa_cerrada = mesa_sin_cobros(restante)

    if mesa_cerrada:
        borrar_mesa_redis(key)
    else:
        guardar_mesa_redis(key, restante)

    return POSAbonoMesaResponse(
        id_mesa=id_mesa,
        tipo="venta",
        id_registro=venta.id_venta,
        total=float(totales.general),
        fecha=fecha,
        cajas={
            "productos": float(totales.productos),
            "adicionales": float(totales.adicionales),
            "recargas": float(totales.recargas),
            "chance": float(totales.chance)
        },
        total_recibido=float(resultado.total_recibido),
        vueltas=float(resultado.vueltas),
        mesa_cerrada=mesa_cerrada,
        mesa=None if mesa_cerrada else restante
    )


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
