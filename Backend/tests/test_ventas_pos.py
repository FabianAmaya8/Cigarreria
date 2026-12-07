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
    db.flush()
    db.refresh(resultado.venta)
    assert resultado.venta.vueltas == Decimal("5000")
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

    # Efectivo con efectivo: pagos_venta guarda el neto, pero la venta
    # conserva las vueltas para el recibo y el historial.
    venta = db.query(Venta).filter_by(clave_operacion=token).one()
    assert venta.vueltas == Decimal("3500")
    assert db.query(PagoVenta).filter_by(id_venta=venta.id_venta, tipo="vuelto").count() == 0
    detalle = client.get(f"/api/ventas/{venta.id_venta}", headers=auth_vendedor).json()
    assert detalle["vueltas"] == 3500
    assert detalle["total_recibido"] == 25000

    # La mesa ya no existe: un reintento no duplica.
    r = client.post(
        f"{base}/cerrar",
        headers=auth_vendedor,
        json={"tipo": "venta", "pagos": [{"id_metodo": EFECTIVO, "monto": 25000}]},
    )
    assert r.status_code == 404
    assert db.query(Venta).filter_by(clave_operacion=token).count() == 1


# ============================================================
# RONDAS Y APODO DE MESA (REDIS)
# ============================================================

def test_rondas_se_consolidan_una_sola_vez_al_cerrar(client, db, vendedor, auth_vendedor, id_mesa_prueba):
    datos = crear_producto_con_stock(db, stock=20)   # unidad 2.000, six 11.000
    base = f"/api/pos/mesas/{id_mesa_prueba}"
    unidad, six = datos["unidad"].id_presentacion, datos["six"].id_presentacion

    r = client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "clave": "ronda-1",
        "productos": [
            {"id_presentacion": unidad, "cantidad": 2},
            {"id_presentacion": six, "cantidad": 1},
            {"id_presentacion": unidad, "cantidad": 1},   # se agrupa con la anterior
        ],
    })
    assert r.status_code == 200, r.text
    mesa_r = r.json()
    assert len(mesa_r["rondas"]) == 1
    ronda1 = mesa_r["rondas"][0]
    assert ronda1["numero"] == 1 and ronda1["id_ronda"] and ronda1["created_at"]
    assert {p["id_presentacion"]: p["cantidad"] for p in ronda1["productos"]} == {unidad: 3, six: 1}
    assert ronda1["total"] == 17000
    assert mesa_r["total"] == 17000

    # Reintento con la misma clave: no se registra otra vez.
    r = client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "clave": "ronda-1", "productos": [{"id_presentacion": unidad, "cantidad": 3}],
    })
    assert r.status_code == 200 and len(r.json()["rondas"]) == 1 and r.json()["total"] == 17000

    r = client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "clave": "ronda-2", "productos": [{"id_presentacion": unidad, "cantidad": 2}],
    })
    assert r.status_code == 200, r.text
    mesa_r = r.json()
    assert [ronda["numero"] for ronda in mesa_r["rondas"]] == [1, 2]
    # La ronda anterior no cambia.
    assert mesa_r["rondas"][0] == ronda1
    assert {p["id_presentacion"]: p["cantidad"] for p in mesa_r["productos"]} == {unidad: 5, six: 1}
    assert mesa_r["total"] == 21000

    # Las rondas no descuentan inventario.
    db.refresh(datos["inventario"])
    assert datos["inventario"].stock == 20

    r = client.post(f"{base}/cerrar", headers=auth_vendedor, json={
        "tipo": "venta", "pagos": [{"id_metodo": EFECTIVO, "monto": 21000}],
    })
    assert r.status_code == 200, r.text
    assert r.json()["total"] == 21000

    # 5 unidades + 1 six (6 unidades) = 11, descontadas una sola vez.
    db.refresh(datos["inventario"])
    assert datos["inventario"].stock == 9
    assert db.query(DetalleVenta).filter_by(id_venta=r.json()["id_registro"]).count() == 2


def test_ronda_sin_stock_no_modifica_la_mesa(client, db, auth_vendedor, id_mesa_prueba):
    datos = crear_producto_con_stock(db, stock=4)
    base = f"/api/pos/mesas/{id_mesa_prueba}"
    unidad = datos["unidad"].id_presentacion

    assert client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": unidad, "cantidad": 3}],
    }).status_code == 200

    # El carrito ya reserva 3; pedir 2 más supera el stock (4).
    r = client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": unidad, "cantidad": 2}],
    })
    assert r.status_code == 400, r.text

    guardada = json.loads(redis_pos.get(f"pos:mesa:{id_mesa_prueba}"))
    assert len(guardada["rondas"]) == 1
    assert guardada["productos"][0]["cantidad"] == 3

    # Ronda vacía o con cantidad inválida.
    assert client.post(f"{base}/rondas", headers=auth_vendedor, json={"productos": []}).status_code == 422
    assert client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": unidad, "cantidad": 0}],
    }).status_code == 422


def test_ronda_con_adicionales_suma_una_sola_vez(client, db, auth_vendedor, id_mesa_prueba):
    datos = crear_producto_con_stock(db, stock=10)   # unidad 2.000
    base = f"/api/pos/mesas/{id_mesa_prueba}"
    unidad = datos["unidad"].id_presentacion

    # Ronda mixta: 1 unidad + 3 tintos de 1.200.
    r = client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "clave": "mixta",
        "productos": [{"id_presentacion": unidad, "cantidad": 1}],
        "adicionales": [{"descripcion": " Tinto ", "valor_unitario": 1200, "cantidad": 3}],
    })
    assert r.status_code == 200, r.text
    mesa_r = r.json()
    ronda = mesa_r["rondas"][0]
    assert ronda["adicionales"] == [{"descripcion": "Tinto", "cantidad": 3, "valor_unitario": 1200, "subtotal": 3600}]
    assert ronda["total"] == 5600 and ronda["cantidad_items"] == 4
    assert [(a["descripcion"], a["valor"], a["ronda"]) for a in mesa_r["adicionales"]] == [("3 × Tinto", 3600, 1)]
    assert mesa_r["total"] == 5600

    # Reintento: no duplica los adicionales.
    r = client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "clave": "mixta",
        "adicionales": [{"descripcion": "Tinto", "valor_unitario": 1200, "cantidad": 3}],
    })
    assert len(r.json()["adicionales"]) == 1 and r.json()["total"] == 5600

    # Ronda solo de adicionales (sin productos).
    r = client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "adicionales": [{"descripcion": "Aromática", "valor_unitario": 1300, "cantidad": 1}],
    })
    assert r.status_code == 200, r.text
    assert r.json()["total"] == 6900
    assert r.json()["adicionales"][1]["descripcion"] == "Aromática"

    # Ronda vacía o adicional inválido.
    assert client.post(f"{base}/rondas", headers=auth_vendedor, json={"adicionales": []}).status_code == 422
    assert client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "adicionales": [{"descripcion": "Tinto", "valor_unitario": 0, "cantidad": 1}],
    }).status_code == 422

    r = client.post(f"{base}/cerrar", headers=auth_vendedor, json={
        "tipo": "venta", "pagos": [{"id_metodo": EFECTIVO, "monto": 6900}],
    })
    assert r.status_code == 200, r.text
    assert r.json()["total"] == 6900
    conceptos = db.query(ConceptoCobro).filter_by(id_venta=r.json()["id_registro"]).all()
    assert sorted(Decimal(c.valor) for c in conceptos) == [Decimal("1300"), Decimal("3600")]


def test_apodo_y_listado_de_mesas(client, db, auth_vendedor, id_mesa_prueba):
    datos = crear_producto_con_stock(db, stock=10)
    base = f"/api/pos/mesas/{id_mesa_prueba}"

    r = client.put(f"{base}/apodo", headers=auth_vendedor, json={"apodo": "  Don Pedro  "})
    assert r.status_code == 200, r.text
    assert r.json()["apodo"] == "Don Pedro"

    def resumen():
        lista = client.get("/api/pos/mesas", headers=auth_vendedor).json()
        return next(m for m in lista if m["id_mesa"] == id_mesa_prueba)

    item = resumen()
    assert item["ocupada"] is True and item["apodo"] == "Don Pedro"
    assert item["cantidad_rondas"] == 0 and item["ultima_ronda"] is None
    assert item["fecha_creacion"] and item["ultima_actividad"]

    client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": datos["unidad"].id_presentacion, "cantidad": 2}],
    })
    item = resumen()
    assert item["cantidad_rondas"] == 1 and item["ultima_ronda"]
    assert item["cantidad_items"] == 2 and item["total"] == 4000

    # Vacío quita el apodo.
    assert client.put(f"{base}/apodo", headers=auth_vendedor, json={"apodo": " "}).json()["apodo"] is None


def test_mesa_rapida_no_usa_rondas_ni_apodo(client, db, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=10)
    base = "/api/pos/mesas/100"
    antes = redis_pos.get("pos:mesa:100")

    assert client.put(f"{base}/apodo", headers=auth_vendedor, json={"apodo": "X"}).status_code == 400
    assert client.post(f"{base}/rondas", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": datos["unidad"].id_presentacion, "cantidad": 1}],
    }).status_code == 400
    assert redis_pos.get("pos:mesa:100") == antes


def test_rondas_requieren_personal(client, cliente_deudor, id_mesa_prueba):
    from tests.conftest import encabezados_de

    r = client.post(
        f"/api/pos/mesas/{id_mesa_prueba}/rondas",
        headers=encabezados_de(cliente_deudor),
        json={"productos": [{"id_presentacion": 1, "cantidad": 1}]},
    )
    assert r.status_code == 403


# ============================================================
# ABONO PARCIAL DE UNA MESA
# ============================================================

def test_abono_parcial_cobra_una_ronda_y_deja_el_resto(client, db, vendedor, auth_vendedor, id_mesa_prueba):
    """Ejemplo: 4 rondas de 4 cervezas; pagan una ronda (4)."""
    datos = crear_producto_con_stock(db, stock=30)   # unidad 2.000
    unidad = datos["unidad"].id_presentacion
    base = f"/api/pos/mesas/{id_mesa_prueba}"

    for numero in range(1, 5):
        r = client.post(f"{base}/rondas", headers=auth_vendedor, json={
            "clave": f"ronda-{numero}", "productos": [{"id_presentacion": unidad, "cantidad": 4}],
        })
        assert r.status_code == 200, r.text
    assert client.post(f"{base}/recarga", headers=auth_vendedor, json={"valor": 5000}).status_code == 200
    mesa_r = client.get(base, headers=auth_vendedor).json()
    assert mesa_r["total"] == 37000
    id_recarga = mesa_r["recargas"][0]["id_recarga"]
    aislar_efectivo(db, vendedor, estimado=0)

    r = client.post(f"{base}/abonar", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": unidad, "id_almacen": 2, "cantidad": 4}],
        "pagos": [{"id_metodo": NEQUI, "monto": 8000}],
        "clave_operacion": "abono-pytest-1",
    })
    assert r.status_code == 200, r.text
    abono = r.json()
    assert abono["tipo"] == "venta" and abono["total"] == 8000 and abono["mesa_cerrada"] is False

    # Venta con las 4 cervezas y 4 unidades menos en el inventario.
    venta = db.get(Venta, abono["id_registro"])
    assert venta.total == Decimal("8000.00") and venta.clave_operacion == "abono:abono-pytest-1"
    detalles = db.query(DetalleVenta).filter_by(id_venta=venta.id_venta).all()
    assert [(d.id_presentacion, d.cantidad) for d in detalles] == [(unidad, 4)]
    db.refresh(datos["inventario"])
    assert datos["inventario"].stock == 26

    # En la mesa quedan 12 cervezas y la recarga; las rondas no cambian.
    guardada = json.loads(redis_pos.get(f"pos:mesa:{id_mesa_prueba}"))
    assert [(p["id_presentacion"], p["cantidad"], p["subtotal"]) for p in guardada["productos"]] == [(unidad, 12, 24000)]
    assert guardada["total"] == 29000 and len(guardada["rondas"]) == 4 and len(guardada["recargas"]) == 1
    assert guardada["abonos"][0]["id_venta"] == venta.id_venta and guardada["abonos"][0]["total"] == 8000
    assert abono["mesa"]["total"] == 29000

    # Reintento con la misma clave: no se registra otra venta.
    r = client.post(f"{base}/abonar", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": unidad, "id_almacen": 2, "cantidad": 4}],
        "pagos": [{"id_metodo": NEQUI, "monto": 8000}],
        "clave_operacion": "abono-pytest-1",
    })
    assert r.status_code == 409
    assert json.loads(redis_pos.get(f"pos:mesa:{id_mesa_prueba}"))["total"] == 29000

    # Más de lo que hay en la mesa o pago insuficiente: no cambia nada.
    r = client.post(f"{base}/abonar", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": unidad, "id_almacen": 2, "cantidad": 13}],
        "pagos": [{"id_metodo": NEQUI, "monto": 26000}],
        "clave_operacion": "abono-pytest-2",
    })
    assert r.status_code == 400 and "solo hay 12" in r.json()["detail"]
    r = client.post(f"{base}/abonar", headers=auth_vendedor, json={
        "recargas": [id_recarga], "pagos": [{"id_metodo": NEQUI, "monto": 4000}],
        "clave_operacion": "abono-pytest-3",
    })
    assert r.status_code == 400
    assert json.loads(redis_pos.get(f"pos:mesa:{id_mesa_prueba}"))["total"] == 29000
    db.refresh(datos["inventario"])
    assert datos["inventario"].stock == 26

    # Nada que cobrar.
    assert client.post(f"{base}/abonar", headers=auth_vendedor, json={
        "pagos": [{"id_metodo": NEQUI, "monto": 1000}], "clave_operacion": "abono-pytest-4",
    }).status_code == 422

    # Se paga todo lo que queda (con vueltas de Nequi en el mismo método): la mesa se cierra.
    r = client.post(f"{base}/abonar", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": unidad, "id_almacen": 2, "cantidad": 12}],
        "recargas": [id_recarga],
        "pagos": [{"id_metodo": NEQUI, "monto": 29000}],
        "clave_operacion": "abono-pytest-5",
    })
    assert r.status_code == 200, r.text
    assert r.json()["mesa_cerrada"] is True and r.json()["mesa"] is None and r.json()["cajas"]["recargas"] == 5000
    assert redis_pos.get(f"pos:mesa:{id_mesa_prueba}") is None
    db.refresh(datos["inventario"])
    assert datos["inventario"].stock == 14
    assert_cajas_consistentes(db)


def test_abono_parcial_y_cierre_como_deuda_del_resto(client, db, vendedor, cliente_deudor, auth_vendedor, id_mesa_prueba):
    datos = crear_producto_con_stock(db, stock=10)
    unidad = datos["unidad"].id_presentacion
    base = f"/api/pos/mesas/{id_mesa_prueba}"
    assert client.post(f"{base}/agregar", headers=auth_vendedor, json={"id_presentacion": unidad, "cantidad": 5}).status_code == 200

    r = client.post(f"{base}/abonar", headers=auth_vendedor, json={
        "productos": [{"id_presentacion": unidad, "id_almacen": 2, "cantidad": 2}],
        "pagos": [{"id_metodo": NEQUI, "monto": 4000}],
        "clave_operacion": "abono-pytest-deuda",
    })
    assert r.status_code == 200, r.text

    r = client.post(f"{base}/cerrar", headers=auth_vendedor, json={
        "tipo": "deuda", "id_usuario_deuda": cliente_deudor.id_usuario,
    })
    assert r.status_code == 200, r.text
    assert r.json()["total"] == 6000
    db.refresh(datos["inventario"])
    assert datos["inventario"].stock == 5
