"""
Fase 7: terceros y pagos a terceros (REGLAS.md §10).
Escenario 9 de REGLAS.md §15.
"""
from decimal import Decimal

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.core.redis import redis_pos
from app.models.proveedores import Proveedor
from app.routers.pos import descontar_stock_carrito
from app.services import cobros_service
from app.services import terceros_service as terceros
from app.services.dinero_service import CAJA_CHANCE, CAJA_PRINCIPAL, CAJA_RECARGAS
from app.services.pagos_service import PagoRecibido
from tests.utilidades import EFECTIVO, assert_cajas_consistentes, mesa, saldos, vaciar_caja

CLAVE_REDIS_BOLSILLOS = "cierre:bolsillos:total"


def crear_tercero(db, id_caja, nombre="Tercero pytest", activo=True):
    """Crea un tercero desactivando antes el activo existente de esa caja."""
    existente = terceros.obtener_tercero_activo(db, id_caja)
    if existente and activo:
        existente.activo = False
        db.flush()

    tercero = Proveedor(nombre=nombre, id_caja_tercero=id_caja, activo=activo)
    db.add(tercero)
    db.flush()
    return tercero


def vender_recargas(db, usuario, recargas=(), chance=()):
    total = sum(recargas) + sum(chance)
    return cobros_service.registrar_venta(
        db,
        mesa=mesa(recargas=recargas, chance=chance),
        pagos=[PagoRecibido(id_metodo=EFECTIVO, monto=Decimal(total))],
        id_usuario=usuario.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    )


# ============================================================
# REGISTRO DE TERCEROS
# ============================================================

def test_un_solo_tercero_activo_por_caja(db):
    crear_tercero(db, CAJA_RECARGAS, "Operador A")

    with pytest.raises(IntegrityError):
        with db.begin_nested():
            db.add(Proveedor(nombre="Operador B", id_caja_tercero=CAJA_RECARGAS, activo=True))
            db.flush()

    # Un tercero inactivo adicional sí se permite.
    crear_tercero(db, CAJA_RECARGAS, "Operador anterior", activo=False)


def test_validaciones_de_asignacion():
    for caja_invalida in (CAJA_PRINCIPAL, 99):
        with pytest.raises(HTTPException):
            terceros.validar_asignacion_tercero("Operador", caja_invalida)

    with pytest.raises(HTTPException):
        terceros.validar_asignacion_tercero("yo", CAJA_RECARGAS)

    terceros.validar_asignacion_tercero("YO", None)
    terceros.validar_asignacion_tercero("Operador", CAJA_CHANCE)


# ============================================================
# ESCENARIO 9: PAGO A TERCERO
# ============================================================

def test_pago_a_tercero_descuenta_su_caja(db, admin, vendedor):
    vaciar_caja(db, CAJA_RECARGAS, admin.id_usuario)
    tercero = crear_tercero(db, CAJA_RECARGAS)
    vender_recargas(db, vendedor, recargas=[100000])
    antes = saldos(db)
    redis_antes = redis_pos.get(CLAVE_REDIS_BOLSILLOS)

    movimiento = terceros.registrar_pago_tercero(
        db, id_proveedor=tercero.id_proveedor, monto=80000, id_usuario=vendedor.id_usuario,
        observaciones="Pago semanal",
    )

    assert saldos(db)[CAJA_RECARGAS] == Decimal("20000")
    assert saldos(db)[CAJA_PRINCIPAL] == antes[CAJA_PRINCIPAL]
    assert saldos(db)[CAJA_CHANCE] == antes[CAJA_CHANCE]
    assert movimiento.tipo_movimiento == "pago_tercero"
    assert movimiento.destino_tipo == "proveedor"
    assert movimiento.destino_id == tercero.id_proveedor
    assert movimiento.id_usuario == vendedor.id_usuario
    # Un pago a tercero no toca Redis.
    assert redis_pos.get(CLAVE_REDIS_BOLSILLOS) == redis_antes
    assert_cajas_consistentes(db)


def test_pago_mayor_al_saldo_es_rechazado(db, admin, vendedor):
    vaciar_caja(db, CAJA_CHANCE, admin.id_usuario)
    tercero = crear_tercero(db, CAJA_CHANCE)
    vender_recargas(db, vendedor, chance=[5000])

    with pytest.raises(HTTPException) as error:
        terceros.registrar_pago_tercero(
            db, id_proveedor=tercero.id_proveedor, monto=5001, id_usuario=vendedor.id_usuario
        )
    assert error.value.status_code == 400
    assert saldos(db)[CAJA_CHANCE] == Decimal("5000")


def test_no_se_paga_a_un_proveedor_que_no_es_tercero(db, vendedor):
    proveedor = Proveedor(nombre="Distribuidora pytest", activo=True)
    db.add(proveedor)
    db.flush()

    with pytest.raises(HTTPException) as error:
        terceros.registrar_pago_tercero(
            db, id_proveedor=proveedor.id_proveedor, monto=1000, id_usuario=vendedor.id_usuario
        )
    assert error.value.status_code == 400


def test_resumen_generado_pagado_y_pendiente(db, admin, vendedor, cliente_deudor):
    tercero = crear_tercero(db, CAJA_RECARGAS)
    inicial = {r.id_caja: r for r in terceros.resumen_terceros(db)}

    # Generado por ventas y por deudas.
    vender_recargas(db, vendedor, recargas=[10000, 5000], chance=[2000])
    cobros_service.registrar_deuda(
        db, mesa=mesa(recargas=[7000]), id_cliente=cliente_deudor.id_usuario,
        id_usuario=vendedor.id_usuario, descontar_inventario=descontar_stock_carrito,
    )
    terceros.registrar_pago_tercero(
        db, id_proveedor=tercero.id_proveedor, monto=12000, id_usuario=vendedor.id_usuario
    )

    final = {r.id_caja: r for r in terceros.resumen_terceros(db)}
    recargas = final[CAJA_RECARGAS]

    assert recargas.tercero.id_proveedor == tercero.id_proveedor
    assert recargas.generado - inicial[CAJA_RECARGAS].generado == Decimal("22000")
    assert recargas.pagado - inicial[CAJA_RECARGAS].pagado == Decimal("12000")
    assert recargas.pendiente - inicial[CAJA_RECARGAS].pendiente == Decimal("10000")
    assert final[CAJA_CHANCE].generado - inicial[CAJA_CHANCE].generado == Decimal("2000")


def test_pago_revertido_no_cuenta_como_pagado(db, admin, vendedor):
    from app.services import dinero_service as dinero

    tercero = crear_tercero(db, CAJA_RECARGAS)
    vender_recargas(db, vendedor, recargas=[30000])
    pagado_antes = terceros.total_pagado(db, CAJA_RECARGAS)

    pago = terceros.registrar_pago_tercero(
        db, id_proveedor=tercero.id_proveedor, monto=9000, id_usuario=vendedor.id_usuario
    )
    assert terceros.total_pagado(db, CAJA_RECARGAS) - pagado_antes == Decimal("9000")

    dinero.revertir_movimiento(db, id_movimiento=pago.id_movimiento, id_usuario=admin.id_usuario, motivo="Error")
    assert terceros.total_pagado(db, CAJA_RECARGAS) == pagado_antes
    assert pago.id_movimiento not in [p.id_movimiento for p in terceros.listar_pagos(db, id_caja=CAJA_RECARGAS)]
    assert_cajas_consistentes(db)


# ============================================================
# HTTP
# ============================================================

def test_flujo_http_terceros(client, db, admin, vendedor, auth_vendedor):
    # Liberar la caja por si existe un tercero activo real.
    existente = terceros.obtener_tercero_activo(db, CAJA_RECARGAS)
    if existente:
        existente.activo = False
        db.flush()

    r = client.post(
        "/api/proveedores/",
        headers=auth_vendedor,
        json={"nombre": "Operador recargas pytest", "id_caja_tercero": CAJA_RECARGAS},
    )
    assert r.status_code == 200, r.text
    id_tercero = r.json()["id_proveedor"]
    assert r.json()["id_caja_tercero"] == CAJA_RECARGAS

    # Segundo tercero activo para la misma caja.
    r = client.post(
        "/api/proveedores/",
        headers=auth_vendedor,
        json={"nombre": "Otro operador pytest", "id_caja_tercero": CAJA_RECARGAS},
    )
    assert r.status_code == 409

    # Caja inválida y proveedor YO.
    r = client.post("/api/proveedores/", headers=auth_vendedor, json={"nombre": "X", "id_caja_tercero": CAJA_PRINCIPAL})
    assert r.status_code == 400

    # Filtro por tipo.
    terceros_listados = client.get("/api/proveedores/?tipo=terceros", headers=auth_vendedor).json()
    productos_listados = client.get("/api/proveedores/?tipo=productos", headers=auth_vendedor).json()
    assert id_tercero in [p["id_proveedor"] for p in terceros_listados]
    assert id_tercero not in [p["id_proveedor"] for p in productos_listados]

    vender_recargas(db, vendedor, recargas=[50000])

    r = client.post(
        "/api/terceros/pagos",
        headers=auth_vendedor,
        json={"id_proveedor": id_tercero, "monto": 30000, "observaciones": "Pago", "clave_operacion": "pt-1"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["id_caja"] == CAJA_RECARGAS
    assert r.json()["tercero"] == "Operador recargas pytest"

    # Reintento con la misma clave.
    r = client.post(
        "/api/terceros/pagos",
        headers=auth_vendedor,
        json={"id_proveedor": id_tercero, "monto": 30000, "clave_operacion": "pt-1"},
    )
    assert r.status_code == 409

    r = client.get("/api/terceros/resumen", headers=auth_vendedor)
    assert r.status_code == 200, r.text
    cajas = {c["id_caja"]: c for c in r.json()["cajas"]}
    assert cajas[CAJA_RECARGAS]["tercero_activo"]["id_proveedor"] == id_tercero

    r = client.get(f"/api/terceros/pagos?id_proveedor={id_tercero}", headers=auth_vendedor)
    assert [p["monto"] for p in r.json()] == ["30000.00"]

    # Sin autenticación.
    assert client.get("/api/terceros/resumen").status_code == 401
