"""
Fase 6: deudas y abonos (REGLAS.md §9).
Escenarios 6 a 8 y 14 de REGLAS.md §15.
"""
import random
from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.core.redis import redis_pos
from app.models.conceptos_cobro import ConceptoCobro
from app.models.deudas import Deuda
from app.models.detalle_deuda import DetalleDeuda
from app.models.libro_mayor import LibroMayor
from app.models.pagos_venta import PagoVenta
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
    vaciar_caja,
)


def pagos(*pares):
    return [PagoRecibido(id_metodo=m, monto=Decimal(str(v))) for m, v in pares]


def crear_deuda(db, vendedor, cliente, la_mesa):
    return cobros_service.registrar_deuda(
        db,
        mesa=la_mesa,
        id_cliente=cliente.id_usuario,
        id_usuario=vendedor.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    ).deuda


def abonar(db, vendedor, id_deuda, *lista_pagos, clave=None):
    return cobros_service.registrar_abono(
        db,
        id_deuda=id_deuda,
        pagos=pagos(*lista_pagos),
        id_usuario=vendedor.id_usuario,
        clave_operacion=clave,
    )


def delta(antes, despues):
    return {c: despues[c] - antes[c] for c in antes}


def estado(deuda) -> str:
    """Estado como texto (en sesión puede ser str o EstadoDeuda)."""
    return getattr(deuda.estado, "value", deuda.estado)


def mesa_ejemplo(db):
    """Deuda de la especificación: 20.000 + 10.000 + 5.000 + 3.000 = 38.000."""
    datos = crear_producto_con_stock(db, stock=50)
    return datos, mesa(
        productos=[item_mesa(datos["unidad"], datos["producto"], 10)],
        recargas=[10000],
        chance=[5000],
        adicionales=[("Botella rota", 3000)],
    )


def transferencias_de(db, id_deuda):
    return (
        db.query(LibroMayor)
        .filter_by(referencia_tipo="deuda", referencia_id=id_deuda, tipo_movimiento="transferencia_deuda")
        .order_by(LibroMayor.destino_id)
        .all()
    )


# ============================================================
# ESCENARIO 6: CREACIÓN DE DEUDA
# ============================================================

def test_deuda_con_productos_recargas_chance_y_adicionales(db, vendedor, cliente_deudor):
    datos, m = mesa_ejemplo(db)
    antes = saldos(db)

    deuda = crear_deuda(db, vendedor, cliente_deudor, m)

    assert deuda.total == Decimal("38000")
    assert deuda.saldo == Decimal("38000")
    assert estado(deuda) == "pendiente"
    assert deuda.id_usuario == cliente_deudor.id_usuario
    assert deuda.id_usuario_registro == vendedor.id_usuario
    assert deuda.clave_operacion == m["token"]

    # Principal -15.000, Recargas +10.000, Chance +5.000.
    assert delta(antes, saldos(db)) == {
        CAJA_PRINCIPAL: Decimal("-15000"), CAJA_RECARGAS: Decimal("10000"), CAJA_CHANCE: Decimal("5000"),
    }

    transferencias = transferencias_de(db, deuda.id_deuda)
    assert [(t.origen_id, t.destino_id, t.monto, t.naturaleza) for t in transferencias] == [
        (CAJA_PRINCIPAL, CAJA_CHANCE, Decimal("5000"), "contable"),
        (CAJA_PRINCIPAL, CAJA_RECARGAS, Decimal("10000"), "contable"),
    ]

    conceptos = db.query(ConceptoCobro).filter_by(id_deuda=deuda.id_deuda).all()
    assert sorted((c.tipo, c.valor) for c in conceptos) == [
        ("adicional", Decimal("3000")),
        ("chance", Decimal("5000")),
        ("recarga", Decimal("10000")),
    ]

    assert db.query(DetalleDeuda).filter_by(id_deuda=deuda.id_deuda).count() == 1
    assert db.query(PagoVenta).filter_by(id_deuda=deuda.id_deuda).count() == 0

    db.refresh(datos["inventario"])
    assert datos["inventario"].stock == 40
    assert_cajas_consistentes(db)


def test_deuda_solo_con_recargas(db, vendedor, cliente_deudor):
    deuda = crear_deuda(db, vendedor, cliente_deudor, mesa(recargas=[8000]))

    assert deuda.total == Decimal("8000")
    assert db.query(DetalleDeuda).filter_by(id_deuda=deuda.id_deuda).count() == 0


def test_la_misma_mesa_no_genera_dos_deudas(db, vendedor, cliente_deudor):
    m = mesa(chance=[2000])
    crear_deuda(db, vendedor, cliente_deudor, m)

    with pytest.raises(HTTPException) as error:
        crear_deuda(db, vendedor, cliente_deudor, m)
    assert error.value.status_code == 409


# ============================================================
# ESCENARIO 8: PRINCIPAL NEGATIVO
# ============================================================

def test_deuda_deja_principal_negativa_sin_rechazarse(db, admin, vendedor, cliente_deudor):
    vaciar_caja(db, CAJA_PRINCIPAL, admin.id_usuario)
    saldo_principal = saldos(db)[CAJA_PRINCIPAL]
    assert saldo_principal == 0

    crear_deuda(db, vendedor, cliente_deudor, mesa(recargas=[10000], chance=[5000]))

    assert saldos(db)[CAJA_PRINCIPAL] == Decimal("-15000")
    assert_cajas_consistentes(db)


# ============================================================
# ESCENARIO 7: ABONOS PARCIALES Y TOTALES
# ============================================================

def test_abono_parcial_y_total_con_vueltas(db, vendedor, cliente_deudor):
    _, m = mesa_ejemplo(db)
    deuda = crear_deuda(db, vendedor, cliente_deudor, m)
    antes = saldos(db)

    parcial = abonar(db, vendedor, deuda.id_deuda, (EFECTIVO, 20000))
    assert parcial.monto_aplicado == Decimal("20000")
    assert parcial.vueltas == 0
    assert deuda.saldo == Decimal("18000")
    assert deuda.total == Decimal("38000")
    assert estado(deuda) == "parcial"

    # Abono final: entrega 20.000 para un saldo de 18.000.
    final = abonar(db, vendedor, deuda.id_deuda, (EFECTIVO, 20000))
    assert final.monto_aplicado == Decimal("18000")
    assert final.vueltas == Decimal("2000")
    assert final.total_recibido == Decimal("20000")

    db.refresh(deuda)
    assert deuda.saldo == 0
    assert deuda.total == Decimal("38000")
    assert estado(deuda) == "pagada"

    # Todo el abono entra a Principal; Recargas y Chance no cambian.
    assert delta(antes, saldos(db)) == {
        CAJA_PRINCIPAL: Decimal("38000"), CAJA_RECARGAS: 0, CAJA_CHANCE: 0,
    }

    # No se repiten las transferencias de la deuda.
    assert len(transferencias_de(db, deuda.id_deuda)) == 2

    abonos = db.query(PagoVenta).filter_by(id_deuda=deuda.id_deuda).order_by(PagoVenta.id_pago).all()
    assert [(p.id_metodo, p.tipo, p.monto) for p in abonos] == [
        (EFECTIVO, "pago", Decimal("20000")),
        (EFECTIVO, "pago", Decimal("18000")),   # neto: vueltas del mismo método
    ]
    assert all(p.id_usuario == vendedor.id_usuario for p in abonos)

    asientos = (
        db.query(LibroMayor)
        .filter_by(referencia_tipo="deuda", referencia_id=deuda.id_deuda, tipo_movimiento="abono_deuda")
        .all()
    )
    assert sorted(a.monto for a in asientos) == [Decimal("18000"), Decimal("20000")]
    assert all(a.destino_id == CAJA_PRINCIPAL for a in asientos)
    assert_cajas_consistentes(db)


def test_abono_a_deuda_pagada_es_rechazado(db, vendedor, cliente_deudor):
    deuda = crear_deuda(db, vendedor, cliente_deudor, mesa(recargas=[5000]))
    abonar(db, vendedor, deuda.id_deuda, (EFECTIVO, 5000))

    with pytest.raises(HTTPException) as error:
        abonar(db, vendedor, deuda.id_deuda, (EFECTIVO, 1000))
    assert error.value.status_code == 400


def test_abono_electronico_mayor_con_vueltas_en_efectivo(db, admin, vendedor, cliente_deudor):
    aislar_efectivo(db, admin, estimado=10000)
    deuda = crear_deuda(db, vendedor, cliente_deudor, mesa(recargas=[15000]))

    resultado = abonar(db, vendedor, deuda.id_deuda, (NEQUI, 20000))

    assert resultado.monto_aplicado == Decimal("15000")
    assert resultado.vueltas == Decimal("5000")
    abonos = db.query(PagoVenta).filter_by(id_deuda=deuda.id_deuda).all()
    assert sorted((p.id_metodo, p.tipo, p.monto) for p in abonos) == [
        (EFECTIVO, "vuelto", Decimal("5000")),
        (NEQUI, "pago", Decimal("20000")),
    ]


def test_abono_con_vueltas_sin_efectivo_es_rechazado(db, admin, vendedor, cliente_deudor):
    aislar_efectivo(db, admin, estimado=0)
    deuda = crear_deuda(db, vendedor, cliente_deudor, mesa(recargas=[15000]))

    with pytest.raises(HTTPException) as error:
        abonar(db, vendedor, deuda.id_deuda, (NEQUI, 20000))
    assert error.value.status_code == 400


def test_abono_con_clave_repetida_no_se_duplica(db, vendedor, cliente_deudor):
    deuda = crear_deuda(db, vendedor, cliente_deudor, mesa(recargas=[30000]))
    abonar(db, vendedor, deuda.id_deuda, (EFECTIVO, 10000), clave="abono-pytest-1")

    with pytest.raises(HTTPException) as error:
        abonar(db, vendedor, deuda.id_deuda, (EFECTIVO, 10000), clave="abono-pytest-1")
    assert error.value.status_code == 409


# ============================================================
# FLUJO POR HTTP
# ============================================================

@pytest.fixture
def id_mesa_prueba():
    id_mesa = random.randint(900_000_000, 999_999_999)
    yield id_mesa
    redis_pos.delete(f"pos:mesa:{id_mesa}")


def test_flujo_http_deuda_y_abonos(client, db, vendedor, cliente_deudor, auth_vendedor, id_mesa_prueba):
    base = f"/api/pos/mesas/{id_mesa_prueba}"
    assert client.post(f"{base}/recarga", headers=auth_vendedor, json={"valor": 10000}).status_code == 200
    assert client.post(f"{base}/chance", headers=auth_vendedor, json={"valor": 5000}).status_code == 200
    assert client.post(f"{base}/adicional", headers=auth_vendedor, json={"descripcion": "Hielo", "valor": 3000}).status_code == 200

    r = client.post(
        f"{base}/cerrar",
        headers=auth_vendedor,
        json={"tipo": "deuda", "id_usuario_deuda": cliente_deudor.id_usuario},
    )
    assert r.status_code == 200, r.text
    id_deuda = r.json()["id_registro"]
    assert r.json()["total"] == 18000

    # Abono con el formato anterior (monto + id_metodo).
    r = client.post(
        f"/api/deudas/{id_deuda}/pagar",
        headers=auth_vendedor,
        json={"monto": 10000, "id_metodo": EFECTIVO},
    )
    assert r.status_code == 200, r.text
    assert r.json()["saldo_restante"] == "8000.00"

    # Abono final con lista de pagos y vueltas.
    r = client.post(
        f"/api/deudas/{id_deuda}/pagar",
        headers=auth_vendedor,
        json={"pagos": [{"id_metodo": EFECTIVO, "monto": 10000}], "observaciones": "Final"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == "pagada"
    assert r.json()["vueltas"] == "2000.00"

    r = client.get(f"/api/deudas/{id_deuda}/detalles", headers=auth_vendedor)
    assert r.status_code == 200, r.text
    detalle = r.json()
    assert detalle["total"] == "18000.00"
    assert detalle["saldo"] == "0.00"
    assert sorted(c["tipo"] for c in detalle["conceptos"]) == ["adicional", "chance", "recarga"]
    assert [a["monto"] for a in detalle["abonos"]] == ["10000.00", "8000.00"]

    # Sin datos de pago válidos.
    r = client.post(f"/api/deudas/{id_deuda}/pagar", headers=auth_vendedor, json={"observaciones": "x"})
    assert r.status_code == 422


def test_listados_filtran_abiertas_pagadas_y_todas(client, db, vendedor, cliente_deudor, auth_vendedor):
    from tests.conftest import encabezados_de

    abierta = crear_deuda(db, vendedor, cliente_deudor, mesa(adicionales=[("Abierta pytest", 5000)]))
    pagada = crear_deuda(db, vendedor, cliente_deudor, mesa(adicionales=[("Pagada pytest", 3000)]))
    aislar_efectivo(db, vendedor, estimado=0)
    abonar(db, vendedor, pagada.id_deuda, (EFECTIVO, 3000))

    def ids(url, encabezados, **params):
        r = client.get(url, headers=encabezados, params=params)
        assert r.status_code == 200, r.text
        return {d["id_deuda"] for d in r.json()}

    # Por defecto, solo abiertas (como antes).
    assert abierta.id_deuda in ids("/api/deudas/", auth_vendedor)
    assert pagada.id_deuda not in ids("/api/deudas/", auth_vendedor)

    pagadas = ids("/api/deudas/", auth_vendedor, estado="pagadas")
    assert pagada.id_deuda in pagadas and abierta.id_deuda not in pagadas
    assert {abierta.id_deuda, pagada.id_deuda} <= ids("/api/deudas/", auth_vendedor, estado="todas")

    # El cliente ve su historial con el mismo filtro.
    propio = encabezados_de(cliente_deudor)
    url = f"/api/deudas/usuario/{cliente_deudor.id_usuario}"
    historial = ids(url, propio, estado="pagadas")
    assert pagada.id_deuda in historial and abierta.id_deuda not in historial
    assert pagada.id_deuda in ids(url, propio, estado="todas")
    assert pagada.id_deuda not in ids(url, propio)

    assert client.get("/api/deudas/", headers=auth_vendedor, params={"estado": "otra"}).status_code == 422
