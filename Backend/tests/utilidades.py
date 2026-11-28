"""
Utilidades compartidas por las pruebas (datos de catálogo, mesas,
saldos). Todo se crea dentro de la transacción aislada de cada prueba.
"""
import uuid
from datetime import timedelta
from decimal import Decimal

from app.core.tiempo import ahora_utc, hoy_negocio
from app.models.cajas import Caja
from app.models.categorias import Categoria
from app.models.cierre_dia import CierreDia
from app.models.inventario import Inventario
from app.models.marcas import Marca
from app.models.presentaciones_producto import PresentacionProducto
from app.models.productos import Producto
from app.services import dinero_service as dinero
from app.services.efectivo_service import obtener_ultimo_cierre

ID_VITRINA = 2
EFECTIVO, TARJETA, DAVIPLATA, NEQUI = 1, 2, 3, 4


def saldo(db, id_caja) -> Decimal:
    db.flush()
    return Decimal(db.get(Caja, id_caja).saldo_actual)


def saldos(db) -> dict:
    return {c: saldo(db, c) for c in (dinero.CAJA_PRINCIPAL, dinero.CAJA_CHANCE, dinero.CAJA_RECARGAS)}


def vaciar_caja(db, id_caja, id_usuario):
    """Deja la caja en 0 mediante un ajuste (si tiene saldo positivo)."""
    actual = saldo(db, id_caja)
    if actual > 0:
        dinero.registrar_ajuste(
            db, id_caja=id_caja, monto=-actual, id_usuario=id_usuario, motivo="Preparar prueba"
        )


def assert_cajas_consistentes(db):
    for id_caja, datos in dinero.verificar_consistencia_cajas(db).items():
        assert datos["coincide"], f"Caja {id_caja}: {datos}"


def crear_producto_con_stock(db, *, stock=100, precio_unidad=2000, precio_six=11000) -> dict:
    """Producto con presentación base y six pack, con stock suelto en Vitrinas."""
    sufijo = uuid.uuid4().hex[:8]

    categoria = Categoria(nombre=f"Cat pytest {sufijo}")
    db.add(categoria)
    db.flush()

    marca = Marca(nombre=f"Marca pytest {sufijo}", id_categoria=categoria.id_categoria)
    db.add(marca)
    db.flush()

    producto = Producto(nombre=f"Producto pytest {sufijo}", id_marca=marca.id_marca, activo=True)
    db.add(producto)
    db.flush()

    unidad = PresentacionProducto(
        id_producto=producto.id_producto,
        nombre="Unidad",
        cantidad_base=1,
        precio_venta=Decimal(str(precio_unidad)),
        codigo_barras=f"PYU{sufijo}",
        es_unidad_base=True,
    )
    six = PresentacionProducto(
        id_producto=producto.id_producto,
        nombre="Six pack",
        cantidad_base=6,
        precio_venta=Decimal(str(precio_six)),
        codigo_barras=f"PYS{sufijo}",
        # Las pruebas de venta arman six packs con unidades sueltas.
        permite_armar_con_sueltas=True,
    )
    db.add_all([unidad, six])
    db.flush()

    inventario = Inventario(id_almacen=ID_VITRINA, id_producto=producto.id_producto, stock=stock)
    db.add(inventario)
    db.flush()

    return {
        "producto": producto,
        "unidad": unidad,
        "six": six,
        "inventario": inventario,
    }


def item_mesa(presentacion, producto, cantidad) -> dict:
    """Línea de carrito con la misma forma que guarda el POS en Redis."""
    precio = float(presentacion.precio_venta)
    return {
        "id_producto": producto.id_producto,
        "id_presentacion": presentacion.id_presentacion,
        "nombre": producto.nombre,
        "nombre_presentacion": presentacion.nombre,
        "cantidad_base": presentacion.cantidad_base,
        "codigo_barras": presentacion.codigo_barras,
        "precio_unitario": precio,
        "imagen": None,
        "cantidad": cantidad,
        "subtotal": precio * cantidad,
        "id_almacen": ID_VITRINA,
    }


def mesa(productos=None, recargas=(), chance=(), adicionales=()) -> dict:
    """Mesa con la estructura del POS. Valores en pesos."""
    return {
        "id_mesa": 0,
        "token": uuid.uuid4().hex,
        "estado": "abierta",
        "productos": list(productos or []),
        "recargas": [{"id_recarga": i + 1, "valor": v} for i, v in enumerate(recargas)],
        "chance": [{"id_chance": i + 1, "valor": v} for i, v in enumerate(chance)],
        "adicionales": [
            {"id_adicional": i + 1, "descripcion": d, "valor": v}
            for i, (d, v) in enumerate(adicionales)
        ],
    }


def aislar_efectivo(db, usuario, *, estimado=0):
    """
    Crea un cierre con periodo_hasta un minuto en el futuro: los pagos
    existentes y los que se creen durante la prueba quedan dentro de ese
    periodo, y el efectivo estimado del turno es exactamente 'estimado'.
    """
    ultimo = obtener_ultimo_cierre(db)
    cierre = CierreDia(
        turno="manana",
        fecha=hoy_negocio(),
        periodo_desde=ultimo.periodo_hasta if ultimo else None,
        periodo_hasta=ahora_utc() + timedelta(seconds=60),
        id_cierre_anterior=ultimo.id_cierre if ultimo else None,
        efectivo_estimado=Decimal(str(estimado)),
        id_usuario=usuario.id_usuario,
    )
    db.add(cierre)
    db.flush()
    return cierre
