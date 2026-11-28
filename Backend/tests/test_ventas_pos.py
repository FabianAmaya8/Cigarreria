"""
Fase 5: ventas del POS (REGLAS.md §6 y §8).
Escenarios 1 a 5 y 14 de REGLAS.md §15.
"""
import json
import random
from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.core.redis import redis_pos
from app.models.conceptos_cobro import ConceptoCobro
from app.models.detalle_venta import DetalleVenta
from app.models.inventario import Inventario
from app.models.libro_mayor import LibroMayor
from app.models.pagos_venta import PagoVenta
from app.models.ventas import Venta
from app.routers.pos import descontar_stock_carrito
from app.services import cobros_service
from app.services.dinero_service import CAJA_CHANCE, CAJA_PRINCIPAL, CAJA_RECARGAS
from app.services.pagos_service import PagoRecibido
from tests.utilidades import (
    EFECTIVO,
    NEQUI,
    aislar_efectivo,
    assert_cajas_consistentes,
    crear_producto_con_stock,
    item_mesa,
    mesa,
    saldos,
)


def pagos(*pares):
    return [PagoRecibido(id_metodo=m, monto=Decimal(str(v))) for m, v in pares]


def vender(db, usuario, la_mesa, *lista_pagos):
    return cobros_service.registrar_venta(
        db,
        mesa=la_mesa,
        pagos=pagos(*lista_pagos),
        id_usuario=usuario.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    )


def delta(antes, despues):
    return {c: despues[c] - antes[c] for c in antes}


def movimientos_de_venta(db, id_venta):
    return (
        db.query(LibroMayor)
        .filter_by(referencia_tipo="venta", referencia_id=id_venta)
        .order_by(LibroMayor.destino_id)
        .all()
    )


# ============================================================
# ESCENARIO 1: VENTA DE PRODUCTOS
# ============================================================

def test_venta_de_productos(db, vendedor):
    datos = crear_producto_con_stock(db, stock=100)
    antes = saldos(db)

    m = mesa(productos=[
        item_mesa(datos["unidad"], datos["producto"], 3),   # 3 x 2.000
        item_mesa(datos["six"], datos["producto"], 1),      # 1 x 11.000 (6 unidades)
    ])
    resultado = vender(db, vendedor, m, (EFECTIVO, 17000))
    venta = resultado.venta

    assert venta.total == Decimal("17000")
    assert venta.estado == "pagada"
    assert venta.clave_operacion == m["token"]
    assert delta(antes, saldos(db)) == {
        CAJA_PRINCIPAL: Decimal("17000"), CAJA_CHANCE: 0, CAJA_RECARGAS: 0,
    }

    # Inventario: 3 + 6 unidades base.
    db.refresh(datos["inventario"])
    assert datos["inventario"].stock == 100 - 9

    assert db.query(DetalleVenta).filter_by(id_venta=venta.id_venta).count() == 2

    movimientos = movimientos_de_venta(db, venta.id_venta)
    assert [(m_.destino_id, m_.monto, m_.tipo_movimiento) for m_ in movimientos] == [
        (CAJA_PRINCIPAL, Decimal("17000"), "venta"),
    ]

    pagos_guardados = db.query(PagoVenta).filter_by(id_venta=venta.id_venta).all()
    assert [(p.id_metodo, p.tipo, p.monto) for p in pagos_guardados] == [
        (EFECTIVO, "pago", Decimal("17000")),
    ]
    assert_cajas_consistentes(db)


# ============================================================
# ESCENARIO 2: RECARGAS Y CHANCE (SIN PRODUCTOS)
# ============================================================

def test_venta_de_recargas_y_chance(db, vendedor):
    antes = saldos(db)

    m = mesa(recargas=[10000, 5000], chance=[3000])
    resultado = vender(db, vendedor, m, (EFECTIVO, 18000))

    assert resultado.venta.total == Decimal("18000")
    assert delta(antes, saldos(db)) == {
        CAJA_PRINCIPAL: 0, CAJA_RECARGAS: Decimal("15000"), CAJA_CHANCE: Decimal("3000"),
    }

    conceptos = db.query(ConceptoCobro).filter_by(id_venta=resultado.venta.id_venta).all()
    assert sorted((c.tipo, c.id_caja, c.valor) for c in conceptos) == [
        ("chance", CAJA_CHANCE, Decimal("3000")),
        ("recarga", CAJA_RECARGAS, Decimal("5000")),
        ("recarga", CAJA_RECARGAS, Decimal("10000")),
    ]
    assert_cajas_consistentes(db)


# ============================================================
# ESCENARIO 3: VARIOS CONCEPTOS
# ============================================================

def test_venta_con_varios_conceptos_distribuye_por_concepto(db, vendedor):
    # Ejemplo de la especificación: productos 20.000, recargas 10.000,
    # chance 5.000, adicionales 3.000 -> Principal 23.000.
    datos = crear_producto_con_stock(db)
    antes = saldos(db)

    m = mesa(
        productos=[item_mesa(datos["unidad"], datos["producto"], 10)],   # 20.000
        recargas=[10000],
        chance=[5000],
        adicionales=[("Botella rota", 3000)],
    )
    resultado = vender(db, vendedor, m, (EFECTIVO, 38000))

    assert resultado.venta.total == Decimal("38000")
    assert delta(antes, saldos(db)) == {
        CAJA_PRINCIPAL: Decimal("23000"), CAJA_RECARGAS: Decimal("10000"), CAJA_CHANCE: Decimal("5000"),
    }

    movimientos = movimientos_de_venta(db, resultado.venta.id_venta)
    assert [(m_.destino_id, m_.monto) for m_ in movimientos] == [
        (CAJA_PRINCIPAL, Decimal("23000")),
        (CAJA_CHANCE, Decimal("5000")),
        (CAJA_RECARGAS, Decimal("10000")),
    ]
    assert all(m_.naturaleza == "fisica" and m_.origen_tipo == "externo" for m_ in movimientos)

    adicional = (
        db.query(ConceptoCobro)
        .filter_by(id_venta=resultado.venta.id_venta, tipo="adicional")
        .one()
    )
    assert adicional.descripcion == "Botella rota"
    assert adicional.id_caja == CAJA_PRINCIPAL
    assert_cajas_consistentes(db)


# ============================================================
# ESCENARIO 4: MÉTODOS MIXTOS (NO CAMBIAN LA DISTRIBUCIÓN)
# ============================================================

def test_metodos_mixtos_no_cambian_la_distribucion(db, vendedor):
    datos = crear_producto_con_stock(db)
    antes = saldos(db)

    m = mesa(
        productos=[item_mesa(datos["unidad"], datos["producto"], 10)],   # 20.000
        recargas=[10000],
    )
    # Todo por Nequi y efectivo: las recargas igual van a Recargas.
    resultado = vender(db, vendedor, m, (NEQUI, 25000), (EFECTIVO, 5000))

    assert delta(antes, saldos(db)) == {
        CAJA_PRINCIPAL: Decimal("20000"), CAJA_RECARGAS: Decimal("10000"), CAJA_CHANCE: 0,
    }

    pagos_guardados = db.query(PagoVenta).filter_by(id_venta=resultado.venta.id_venta).all()
    assert sorted((p.id_metodo, p.tipo, p.monto) for p in pagos_guardados) == [
        (EFECTIVO, "pago", Decimal("5000")),
        (NEQUI, "pago", Decimal("25000")),
    ]
    # No hay transferencias para compensar el pago electrónico.
    assert (
        db.query(LibroMayor)
        .filter_by(referencia_tipo="venta", referencia_id=resultado.venta.id_venta)
        .filter(LibroMayor.tipo_movimiento != "venta")
        .count()
        == 0
    )


# ============================================================
# ESCENARIO 5: PAGO ELECTRÓNICO MAYOR CON VUELTAS EN EFECTIVO
# ============================================================

def test_nequi_mayor_al_total_con_vueltas_en_efectivo(db, admin, vendedor):
    aislar_efectivo(db, admin, estimado=50000)
    datos = crear_producto_con_stock(db)
    antes = saldos(db)

    # Total 15.000: 5 unidades a 3.000 (precio capturado en la mesa).
    m = mesa(productos=[item_mesa(datos["unidad"], datos["producto"], 5)])
    m["productos"][0]["precio_unitario"] = 3000
    m["productos"][0]["subtotal"] = 15000

    resultado = vender(db, vendedor, m, (NEQUI, 20000))

    assert resultado.vueltas == Decimal("5000")
    assert resultado.total_recibido == Decimal("20000")
    # La caja recibe solo el valor neto de la venta.
    assert delta(antes, saldos(db))[CAJA_PRINCIPAL] == Decimal("15000")

    pagos_guardados = db.query(PagoVenta).filter_by(id_venta=resultado.venta.id_venta).all()
    assert sorted((p.id_metodo, p.tipo, p.monto) for p in pagos_guardados) == [
        (EFECTIVO, "vuelto", Decimal("5000")),
        (NEQUI, "pago", Decimal("20000")),
    ]


def test_vueltas_sin_efectivo_suficiente_son_rechazadas(db, admin, vendedor):
    aislar_efectivo(db, admin, estimado=4999)
    antes = saldos(db)
    m = mesa(recargas=[15000])

    with pytest.raises(HTTPException) as error:
        vender(db, vendedor, m, (NEQUI, 20000))

    assert error.value.status_code == 400
    assert "Efectivo insuficiente" in error.value.detail
    assert saldos(db) == antes
    assert db.query(Venta).filter_by(clave_operacion=m["token"]).count() == 0


def test_efectivo_con_vueltas_en_efectivo_no_valida_estimado(db, admin, vendedor):
    # Las vueltas salen del mismo efectivo entregado: no requiere caja.
    aislar_efectivo(db, admin, estimado=0)
    m = mesa(recargas=[15000])

    resultado = vender(db, vendedor, m, (EFECTIVO, 20000))

    assert resultado.vueltas == Decimal("5000")
    pagos_guardados = db.query(PagoVenta).filter_by(id_venta=resultado.venta.id_venta).all()
    assert [(p.id_metodo, p.tipo, p.monto) for p in pagos_guardados] == [
        (EFECTIVO, "pago", Decimal("15000")),
    ]


# ============================================================
# ESCENARIO 14: REINTENTOS Y VALIDACIONES
# ============================================================

def test_la_misma_mesa_no_se_registra_dos_veces(db, vendedor):
    m = mesa(recargas=[10000])
    vender(db, vendedor, m, (EFECTIVO, 10000))
    antes = saldos(db)

    with pytest.raises(HTTPException) as error:
        vender(db, vendedor, m, (EFECTIVO, 10000))

    assert error.value.status_code == 409
    assert saldos(db) == antes
    assert db.query(Venta).filter_by(clave_operacion=m["token"]).count() == 1


def test_pago_insuficiente_no_registra_nada(db, vendedor):
    datos = crear_producto_con_stock(db, stock=10)
    antes = saldos(db)
    m = mesa(productos=[item_mesa(datos["unidad"], datos["producto"], 2)], recargas=[10000])

    # Antes solo se exigía cubrir los productos; ahora el total general.
    with pytest.raises(HTTPException) as error:
        vender(db, vendedor, m, (EFECTIVO, 4000))

    assert error.value.status_code == 400
    assert saldos(db) == antes
    db.refresh(datos["inventario"])
    assert datos["inventario"].stock == 10


def test_mesa_vacia_es_rechazada(db, vendedor):
    with pytest.raises(HTTPException) as error:
        vender(db, vendedor, mesa(), (EFECTIVO, 1000))
    assert error.value.status_code == 400


# ============================================================
# FLUJO COMPLETO POR HTTP (POS + REDIS)
# ============================================================

@pytest.fixture
def id_mesa_prueba():
    """Mesa con id alto y aleatorio en Redis; se elimina al terminar."""
    id_mesa = random.randint(900_000_000, 999_999_999)
    yield id_mesa
    redis_pos.delete(f"pos:mesa:{id_mesa}")


def test_flujo_http_venta_con_adicional(client, db, vendedor, auth_vendedor, id_mesa_prueba):
    datos = crear_producto_con_stock(db, stock=20)
    base = f"/api/pos/mesas/{id_mesa_prueba}"

    r = client.post(f"{base}/agregar", headers=auth_vendedor, json={"codigo_barras": datos["unidad"].codigo_barras, "cantidad": 2})
    assert r.status_code == 200, r.text
    assert r.json()["token"]

    assert client.post(f"{base}/recarga", headers=auth_vendedor, json={"valor": 10000, "descripcion": "Claro"}).status_code == 200
    assert client.post(f"{base}/chance", headers=auth_vendedor, json={"valor": 5000}).status_code == 200

    r = client.post(f"{base}/adicional", headers=auth_vendedor, json={"descripcion": "Botella rota", "valor": 3000})
    assert r.status_code == 200, r.text
    assert r.json()["total"] == 22000

    # Editar el adicional y validar descripción obligatoria.
    r = client.put(f"{base}/editar-distinto", headers=auth_vendedor, json={"tipo": "adicional", "id_adicional": 1, "valor": 2500})
    assert r.status_code == 200 and r.json()["total"] == 21500
    assert client.post(f"{base}/adicional", headers=auth_vendedor, json={"descripcion": "  ", "valor": 100}).status_code == 400

    token = json.loads(redis_pos.get(f"pos:mesa:{id_mesa_prueba}"))["token"]
    antes = saldos(db)

    r = client.post(
        f"{base}/cerrar",
        headers=auth_vendedor,
        json={"tipo": "venta", "pagos": [{"id_metodo": EFECTIVO, "monto": 25000}]},
    )
    assert r.status_code == 200, r.text
    cuerpo = r.json()
    assert cuerpo["total"] == 21500
    assert cuerpo["vueltas"] == 3500
    assert cuerpo["total_recibido"] == 25000
    assert cuerpo["cajas"] == {"productos": 4000, "adicionales": 2500, "recargas": 10000, "chance": 5000}

    assert delta(antes, saldos(db)) == {
        CAJA_PRINCIPAL: Decimal("6500"), CAJA_RECARGAS: Decimal("10000"), CAJA_CHANCE: Decimal("5000"),
    }
    assert db.query(Venta).filter_by(clave_operacion=token).count() == 1
    assert redis_pos.get(f"pos:mesa:{id_mesa_prueba}") is None

    # La mesa ya no existe: un reintento no duplica.
    r = client.post(
        f"{base}/cerrar",
        headers=auth_vendedor,
        json={"tipo": "venta", "pagos": [{"id_metodo": EFECTIVO, "monto": 25000}]},
    )
    assert r.status_code == 404
    assert db.query(Venta).filter_by(clave_operacion=token).count() == 1
