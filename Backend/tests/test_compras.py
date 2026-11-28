"""
Fase 10: compras (presentaciones, recepción con descomposición,
devoluciones, pagos y anulaciones) y estadísticas.
REGLAS.md §5, §6 y §13.
"""
from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.models.bolsillo import Bolsillo
from app.models.compensaciones import Compensacion
from app.models.compras import Compra
from app.models.detalle_compra import DetalleCompra
from app.models.inventario import Inventario
from app.models.inventario_presentaciones import InventarioPresentacion
from app.models.libro_mayor import LibroMayor
from app.models.movimientos_inventario import MovimientoInventario
from app.models.presentaciones_producto import PresentacionProducto
from app.models.proveedores import Proveedor
from app.services import bolsillos_service
from app.services import compras_service
from app.services import dinero_service as dinero
from app.services.compras_service import OrigenPago
from app.services.dinero_service import CAJA_PRINCIPAL, CAJA_RECARGAS
from tests.utilidades import assert_cajas_consistentes, crear_producto_con_stock, saldos, vaciar_caja

VITRINAS = 2


# ============================================================
# DATOS
# ============================================================

@pytest.fixture
def catalogo(db):
    """Cerveza: unidad (1), six pack (6) y paca (24 -> 4 six packs al recibir)."""
    datos = crear_producto_con_stock(db, stock=0)
    paca = PresentacionProducto(
        id_producto=datos["producto"].id_producto,
        nombre="Paca",
        cantidad_base=24,
        precio_venta=Decimal("40000"),
        permite_venta=False,
        id_presentacion_destino=datos["six"].id_presentacion,
        descomponer_al_recibir=True,
    )
    db.add(paca)
    db.flush()
    datos["paca"] = paca
    return datos


@pytest.fixture
def proveedor(db):
    proveedor = Proveedor(nombre="Distribuidora pytest", activo=True)
    db.add(proveedor)
    db.flush()
    return proveedor


def crear_compra(db, proveedor, usuario, lineas):
    """lineas: [(presentacion, cantidad, precio)] — inserta como lo hace el router."""
    compra = Compra(id_proveedor=proveedor.id_proveedor, total=Decimal("0"))
    db.add(compra)
    db.flush()
    total = Decimal("0")
    for presentacion, cantidad, precio in lineas:
        db.add(DetalleCompra(
            id_compra=compra.id_compra,
            id_producto=presentacion.id_producto,
            id_presentacion=presentacion.id_presentacion,
            factor_conversion=presentacion.cantidad_base,
            cantidad_solicitada=cantidad,
            precio_pedido=Decimal(str(precio)),
        ))
        total += Decimal(str(precio)) * cantidad
    compra.total = total
    db.flush()
    db.refresh(compra)
    return compra


def recibir(db, compra, usuario, cantidades):
    for detalle, cantidad in zip(compra.detalles, cantidades):
        detalle.cantidad_recibida = cantidad
        detalle.precio_recibido = detalle.precio_pedido
        compras_service.registrar_entrada_recepcion(
            db, detalle=detalle, cantidad=cantidad, id_almacen=VITRINAS,
            id_usuario=usuario.id_usuario, id_compra=compra.id_compra,
        )
    db.flush()


def selladas(db, inventario, presentacion):
    fila = (
        db.query(InventarioPresentacion)
        .filter_by(id_inventario=inventario.id_inventario, id_presentacion=presentacion.id_presentacion)
        .first()
    )
    return fila.cantidad_sellada if fila else 0


def dar_saldo_principal(db, admin, monto):
    dinero.registrar_ajuste(db, id_caja=CAJA_PRINCIPAL, monto=monto, id_usuario=admin.id_usuario, motivo="Fondo de prueba")


# ============================================================
# RECEPCIÓN POR PRESENTACIÓN
# ============================================================

def test_recepcion_de_unidades_y_presentaciones_selladas(db, vendedor, catalogo, proveedor):
    compra = crear_compra(db, proveedor, vendedor, [
        (catalogo["unidad"], 10, 2000),
        (catalogo["six"], 3, 10000),
    ])

    # Crear la compra no mueve inventario.
    db.refresh(catalogo["inventario"])
    assert catalogo["inventario"].stock == 0

    recibir(db, compra, vendedor, [10, 3])

    db.refresh(catalogo["inventario"])
    assert catalogo["inventario"].stock == 10
    assert selladas(db, catalogo["inventario"], catalogo["six"]) == 3

    movimiento_six = (
        db.query(MovimientoInventario)
        .filter_by(id_presentacion=catalogo["six"].id_presentacion, tipo="entrada")
        .one()
    )
    assert movimiento_six.cantidad == 18            # unidades base
    assert movimiento_six.cantidad_presentacion == 3
    assert movimiento_six.factor_conversion == 6
    assert movimiento_six.tipo_stock == "sellado"


def test_paca_se_descompone_en_six_packs_al_recibir(db, vendedor, catalogo, proveedor):
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["paca"], 3, 38000)])

    recibir(db, compra, vendedor, [3])

    # 3 pacas -> 12 six packs; la paca no queda en stock.
    assert selladas(db, catalogo["inventario"], catalogo["six"]) == 12
    assert selladas(db, catalogo["inventario"], catalogo["paca"]) == 0

    movimiento = db.query(MovimientoInventario).filter_by(id_presentacion=catalogo["paca"].id_presentacion).one()
    assert movimiento.tipo_stock == "conversion"
    assert movimiento.id_presentacion_destino == catalogo["six"].id_presentacion
    assert movimiento.cantidad_destino == 12
    assert movimiento.cantidad == 72
    # Se conserva el factor histórico de la compra.
    assert compra.detalles[0].factor_conversion == 24


# ============================================================
# DEVOLUCIONES
# ============================================================

def test_devolucion_de_compra_descompuesta(db, vendedor, catalogo, proveedor):
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["paca"], 2, 38000)])
    recibir(db, compra, vendedor, [2])
    assert selladas(db, catalogo["inventario"], catalogo["six"]) == 8

    compras_service.registrar_salida_devolucion(
        db, detalle=compra.detalles[0], cantidad=1, id_almacen=VITRINAS,
        id_usuario=vendedor.id_usuario, id_compra=compra.id_compra,
    )

    # Devolver 1 paca descuenta los 4 six packs resultantes.
    assert selladas(db, catalogo["inventario"], catalogo["six"]) == 4


def test_devolucion_no_reconstruye_con_sueltas(db, vendedor, catalogo, proveedor):
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["paca"], 1, 38000)])
    recibir(db, compra, vendedor, [1])

    # Se abren los six packs (quedan sueltas suficientes, pero no selladas).
    existencia = (
        db.query(InventarioPresentacion)
        .filter_by(id_inventario=catalogo["inventario"].id_inventario, id_presentacion=catalogo["six"].id_presentacion)
        .one()
    )
    existencia.cantidad_sellada = 1
    catalogo["inventario"].stock = 500
    db.flush()

    with pytest.raises(HTTPException) as error:
        compras_service.registrar_salida_devolucion(
            db, detalle=compra.detalles[0], cantidad=1, id_almacen=VITRINAS,
            id_usuario=vendedor.id_usuario, id_compra=compra.id_compra,
        )

    assert error.value.status_code == 400
    assert "No se reconstruyen" in error.value.detail
    db.refresh(catalogo["inventario"])
    assert catalogo["inventario"].stock == 500


# ============================================================
# PAGOS Y ANULACIONES
# ============================================================

def test_pago_desde_caja_y_anulacion(db, admin, vendedor, catalogo, proveedor):
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["unidad"], 10, 2000)])   # 20.000
    vaciar_caja(db, CAJA_PRINCIPAL, admin.id_usuario)
    dar_saldo_principal(db, admin, 50000)

    pago = compras_service.registrar_pago(
        db, id_compra=compra.id_compra, monto=12000,
        origenes=[OrigenPago("caja", CAJA_PRINCIPAL, Decimal("12000"))],
        id_usuario=vendedor.id_usuario,
    )

    assert saldos(db)[CAJA_PRINCIPAL] == Decimal("38000")
    assert compra.estado_pago == "parcial"
    asiento = db.query(LibroMayor).filter_by(id_pago_compra=pago.id_pago_compra).one()
    assert (asiento.tipo_movimiento, asiento.origen_tipo, asiento.destino_tipo) == ("pago_compra", "caja", "proveedor")
    assert asiento.id_compra == compra.id_compra and asiento.destino_id == proveedor.id_proveedor

    # No se puede pagar más del saldo pendiente.
    with pytest.raises(HTTPException):
        compras_service.registrar_pago(
            db, id_compra=compra.id_compra, monto=8001,
            origenes=[OrigenPago("caja", CAJA_PRINCIPAL, Decimal("8001"))], id_usuario=vendedor.id_usuario,
        )

    compras_service.anular_pago(db, id_pago_compra=pago.id_pago_compra, id_usuario=admin.id_usuario)

    assert saldos(db)[CAJA_PRINCIPAL] == Decimal("50000")
    assert pago.estado == "anulado"
    assert compra.estado_pago == "pendiente"
    # El asiento original se conserva y existe su reversión.
    assert db.get(LibroMayor, asiento.id_movimiento).estado == "activo"
    assert db.query(LibroMayor).filter_by(id_movimiento_revertido=asiento.id_movimiento).count() == 1

    with pytest.raises(HTTPException):
        compras_service.anular_pago(db, id_pago_compra=pago.id_pago_compra, id_usuario=admin.id_usuario)

    assert_cajas_consistentes(db)


def test_pago_sin_saldo_en_caja_es_rechazado(db, admin, vendedor, catalogo, proveedor):
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["unidad"], 10, 2000)])
    vaciar_caja(db, CAJA_RECARGAS, admin.id_usuario)

    with pytest.raises(HTTPException) as error:
        compras_service.registrar_pago(
            db, id_compra=compra.id_compra, monto=1000,
            origenes=[OrigenPago("caja", CAJA_RECARGAS, Decimal("1000"))], id_usuario=vendedor.id_usuario,
        )
    assert error.value.status_code == 400


def test_origen_con_monto_negativo_es_rechazado(db, admin, vendedor, catalogo, proveedor):
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["unidad"], 10, 2000)])
    dar_saldo_principal(db, admin, 50000)

    with pytest.raises(HTTPException):
        compras_service.registrar_pago(
            db, id_compra=compra.id_compra, monto=1000,
            origenes=[
                OrigenPago("caja", CAJA_PRINCIPAL, Decimal("2000")),
                OrigenPago("caja", CAJA_RECARGAS, Decimal("-1000")),
            ],
            id_usuario=vendedor.id_usuario,
        )


def test_pago_desde_bolsillo_y_anulacion(db, admin, vendedor, catalogo, proveedor):
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["unidad"], 5, 2000)])   # 10.000
    bolsillo = Bolsillo(nombre="Compras pytest", saldo_actual=Decimal("15000"))
    db.add(bolsillo)
    db.flush()
    # El saldo inicial entra al libro como asignación desde el disponible.
    db.add(LibroMayor(
        tipo_movimiento="movimiento_bolsillo", origen_tipo="disponible_bolsillos", destino_tipo="bolsillo",
        destino_id=bolsillo.id_bolsillo, monto=Decimal("15000"), id_usuario=admin.id_usuario,
    ))
    db.flush()
    disponible = bolsillos_service.disponible_db(db)

    pago = compras_service.registrar_pago(
        db, id_compra=compra.id_compra, monto=10000,
        origenes=[OrigenPago("bolsillo", bolsillo.id_bolsillo, Decimal("10000"))], id_usuario=vendedor.id_usuario,
    )

    assert bolsillo.saldo_actual == Decimal("5000")
    assert compra.estado_pago == "pagada"
    asiento = db.query(LibroMayor).filter_by(id_pago_compra=pago.id_pago_compra).one()
    assert (asiento.origen_tipo, asiento.destino_tipo, asiento.tipo_movimiento) == ("bolsillo", "proveedor", "pago_compra")
    assert bolsillos_service.saldo_bolsillo_segun_libro(db, bolsillo.id_bolsillo) == Decimal("5000")

    compras_service.anular_pago(db, id_pago_compra=pago.id_pago_compra, id_usuario=admin.id_usuario)

    assert bolsillo.saldo_actual == Decimal("15000")
    assert bolsillos_service.saldo_bolsillo_segun_libro(db, bolsillo.id_bolsillo) == Decimal("15000")
    # El disponible para bolsillos no cambia por pagos de compra.
    assert bolsillos_service.disponible_db(db) == disponible
    assert_cajas_consistentes(db)


def crear_bolsillo_con_saldo(db, admin, nombre, saldo):
    """Bolsillo con saldo asignado desde el disponible (registrado en el libro)."""
    bolsillo = Bolsillo(nombre=nombre, saldo_actual=Decimal(str(saldo)))
    db.add(bolsillo)
    db.flush()
    db.add(LibroMayor(
        tipo_movimiento="movimiento_bolsillo", origen_tipo="disponible_bolsillos", destino_tipo="bolsillo",
        destino_id=bolsillo.id_bolsillo, monto=Decimal(str(saldo)), id_usuario=admin.id_usuario,
    ))
    db.flush()
    return bolsillo


def test_compensacion_pago_parcial_desde_principal(db, admin, vendedor, catalogo, proveedor):
    # Bavaria: 500.000; el bolsillo aporta 400.000 y Principal adelanta 100.000.
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["paca"], 10, 50000)])
    bavaria = crear_bolsillo_con_saldo(db, admin, "Bavaria pytest", 400000)
    vaciar_caja(db, CAJA_PRINCIPAL, admin.id_usuario)
    dar_saldo_principal(db, admin, 150000)

    pago = compras_service.registrar_pago(
        db, id_compra=compra.id_compra, monto=500000,
        origenes=[
            OrigenPago("bolsillo", bavaria.id_bolsillo, Decimal("400000")),
            OrigenPago("caja", CAJA_PRINCIPAL, Decimal("100000")),
        ],
        id_usuario=vendedor.id_usuario,
    )
    assert bavaria.saldo_actual == 0
    assert saldos(db)[CAJA_PRINCIPAL] == Decimal("50000")

    # Más tarde el bolsillo recibe dinero y se compensa a Principal.
    db.add(LibroMayor(
        tipo_movimiento="movimiento_bolsillo", origen_tipo="disponible_bolsillos", destino_tipo="bolsillo",
        destino_id=bavaria.id_bolsillo, monto=Decimal("100000"), id_usuario=admin.id_usuario,
    ))
    bavaria.saldo_actual = Decimal("100000")
    db.flush()

    compensacion = compras_service.crear_compensacion(
        db, id_caja=CAJA_PRINCIPAL, id_bolsillo=bavaria.id_bolsillo, monto=100000,
        id_usuario=vendedor.id_usuario, id_pago_compra=pago.id_pago_compra,
    )
    assert compensacion.id_compra == compra.id_compra

    # No se puede registrar más de lo que la caja aportó al pago.
    with pytest.raises(HTTPException):
        compras_service.crear_compensacion(
            db, id_caja=CAJA_PRINCIPAL, id_bolsillo=bavaria.id_bolsillo, monto=1,
            id_usuario=vendedor.id_usuario, id_pago_compra=pago.id_pago_compra,
        )

    compras_service.abonar_compensacion(db, id_compensacion=compensacion.id_compensacion, monto=60000, id_usuario=vendedor.id_usuario)
    assert compensacion.estado == "parcial"
    assert bavaria.saldo_actual == Decimal("40000")
    assert saldos(db)[CAJA_PRINCIPAL] == Decimal("110000")

    compras_service.abonar_compensacion(db, id_compensacion=compensacion.id_compensacion, monto=40000, id_usuario=vendedor.id_usuario)
    assert compensacion.estado == "compensada"
    assert compensacion.monto_compensado == Decimal("100000")
    assert bavaria.saldo_actual == 0
    assert saldos(db)[CAJA_PRINCIPAL] == Decimal("150000")

    with pytest.raises(HTTPException):
        compras_service.abonar_compensacion(db, id_compensacion=compensacion.id_compensacion, monto=1, id_usuario=vendedor.id_usuario)

    asientos = db.query(LibroMayor).filter_by(tipo_movimiento="compensacion", referencia_id=compensacion.id_compensacion).all()
    assert sorted(a.monto for a in asientos) == [Decimal("40000"), Decimal("60000")]
    assert all(a.origen_tipo == "bolsillo" and a.destino_tipo == "caja" and a.destino_id == CAJA_PRINCIPAL for a in asientos)
    # El pago original no cambia.
    assert pago.estado == "registrado" and pago.monto == Decimal("500000")
    assert bolsillos_service.saldo_bolsillo_segun_libro(db, bavaria.id_bolsillo) == 0
    assert_cajas_consistentes(db)


def test_compensacion_regresa_a_la_caja_que_adelanto(db, admin, vendedor, catalogo, proveedor):
    # Pago completo desde Recargas: la compensación vuelve a Recargas, no a Principal.
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["unidad"], 10, 3000)])
    bolsillo = crear_bolsillo_con_saldo(db, admin, "Proveedor pytest", 30000)
    vaciar_caja(db, CAJA_RECARGAS, admin.id_usuario)
    dinero.registrar_ajuste(db, id_caja=CAJA_RECARGAS, monto=30000, id_usuario=admin.id_usuario, motivo="Fondo")
    principal_antes = saldos(db)[CAJA_PRINCIPAL]

    pago = compras_service.registrar_pago(
        db, id_compra=compra.id_compra, monto=30000,
        origenes=[OrigenPago("caja", CAJA_RECARGAS, Decimal("30000"))], id_usuario=vendedor.id_usuario,
    )

    # Principal no participó en el pago.
    with pytest.raises(HTTPException):
        compras_service.crear_compensacion(
            db, id_caja=CAJA_PRINCIPAL, id_bolsillo=bolsillo.id_bolsillo, monto=1000,
            id_usuario=vendedor.id_usuario, id_pago_compra=pago.id_pago_compra,
        )

    compensacion = compras_service.crear_compensacion(
        db, id_caja=CAJA_RECARGAS, id_bolsillo=bolsillo.id_bolsillo, monto=30000,
        id_usuario=vendedor.id_usuario, id_pago_compra=pago.id_pago_compra,
    )
    compras_service.abonar_compensacion(db, id_compensacion=compensacion.id_compensacion, monto=30000, id_usuario=vendedor.id_usuario)

    assert saldos(db)[CAJA_RECARGAS] == Decimal("30000")
    assert saldos(db)[CAJA_PRINCIPAL] == principal_antes
    assert_cajas_consistentes(db)


def test_compensacion_sin_saldo_en_el_bolsillo(db, admin, vendedor):
    bolsillo = crear_bolsillo_con_saldo(db, admin, "Vacío pytest", 1000)
    compensacion = compras_service.crear_compensacion(
        db, id_caja=CAJA_PRINCIPAL, id_bolsillo=bolsillo.id_bolsillo, monto=5000, id_usuario=vendedor.id_usuario,
    )

    with pytest.raises(HTTPException) as error:
        compras_service.abonar_compensacion(db, id_compensacion=compensacion.id_compensacion, monto=2000, id_usuario=vendedor.id_usuario)
    assert error.value.status_code == 400
    assert bolsillo.saldo_actual == Decimal("1000")


def test_devolucion_de_una_lata_abre_el_six_pack(client, db, vendedor, auth_vendedor, catalogo, proveedor):
    compra = crear_compra(db, proveedor, vendedor, [(catalogo["six"], 2, 10000)])
    recibir(db, compra, vendedor, [2])
    compra.fecha_recepcion = compra.fecha_pedido
    db.commit()
    detalle = compra.detalles[0]

    # Una lata vacía: se devuelve 1 unidad base.
    r = client.post(f"/api/compras/{compra.id_compra}/devoluciones", headers=auth_vendedor, json={
        "id_almacen": VITRINAS,
        "detalles": [{"id_detalle_compra": detalle.id_detalle_compra, "cantidad": 1, "unidad": "base", "motivo": "Lata vacía"}],
    })
    assert r.status_code == 200, r.text
    linea = r.json()["detalles"][0]
    assert (linea["cantidad"], linea["factor_conversion"], linea["cantidad_base"]) == (1, 1, 1)
    assert linea["id_presentacion"] == catalogo["unidad"].id_presentacion
    assert linea["motivo"] == "Lata vacía"

    # Se abrió un six pack: queda 1 sellado y 5 sueltas.
    db.refresh(catalogo["inventario"])
    assert selladas(db, catalogo["inventario"], catalogo["six"]) == 1
    assert catalogo["inventario"].stock == 5
    assert db.query(MovimientoInventario).filter_by(tipo="apertura", id_presentacion=catalogo["six"].id_presentacion).count() == 1

    # Límite: recibidas 12 unidades, devuelta 1 -> no se pueden devolver 12 más.
    r = client.post(f"/api/compras/{compra.id_compra}/devoluciones", headers=auth_vendedor, json={
        "detalles": [{"id_detalle_compra": detalle.id_detalle_compra, "cantidad": 12, "unidad": "base"}],
    })
    assert r.status_code == 400

    # La devolución no mueve dinero.
    assert db.query(LibroMayor).filter_by(id_compra=compra.id_compra).count() == 0


# ============================================================
# FLUJO HTTP
# ============================================================

def test_flujo_http_compra(client, db, admin, vendedor, auth_vendedor, catalogo, proveedor):
    dar_saldo_principal(db, admin, 100000)
    tercero = Proveedor(nombre="Tercero no proveedor", activo=True, id_caja_tercero=CAJA_RECARGAS)
    existente = db.query(Proveedor).filter_by(id_caja_tercero=CAJA_RECARGAS, activo=True).first()
    if existente:
        tercero = existente
    else:
        db.add(tercero)
    db.commit()

    # Un tercero no puede ser proveedor de una compra.
    r = client.post("/api/compras/", headers=auth_vendedor, json={
        "id_proveedor": tercero.id_proveedor,
        "detalles": [{"id_presentacion": catalogo["six"].id_presentacion, "cantidad_solicitada": 1, "precio_pedido": 1000}],
    })
    assert r.status_code == 400

    r = client.post("/api/compras/", headers=auth_vendedor, json={
        "id_proveedor": proveedor.id_proveedor,
        "detalles": [
            {"id_presentacion": catalogo["paca"].id_presentacion, "cantidad_solicitada": 2, "precio_pedido": 38000},
            {"id_presentacion": catalogo["unidad"].id_presentacion, "cantidad_solicitada": 10, "precio_pedido": 2000},
        ],
    })
    assert r.status_code == 200, r.text
    compra = r.json()
    assert compra["total"] == "96000.00"
    detalle_paca = next(d for d in compra["detalles"] if d["id_presentacion"] == catalogo["paca"].id_presentacion)
    assert detalle_paca["factor_conversion"] == 24
    assert detalle_paca["cantidad_base_solicitada"] == 48

    # Los estados de pago no se editan a mano.
    r = client.put(f"/api/compras/{compra['id_compra']}", headers=auth_vendedor, json={"estado_pago": "pagada"})
    assert r.status_code == 400

    r = client.post(f"/api/compras/{compra['id_compra']}/recepcion", headers=auth_vendedor, json={
        "id_almacen_destino": VITRINAS,
        "detalles": [
            {"id_detalle_compra": d["id_detalle_compra"], "cantidad_recibida": d["cantidad_solicitada"]}
            for d in compra["detalles"]
        ],
    })
    assert r.status_code == 200, r.text
    assert r.json()["estado_recepcion"] == "completa"
    assert selladas(db, catalogo["inventario"], catalogo["six"]) == 8

    r = client.post(f"/api/compras/{compra['id_compra']}/pagos", headers=auth_vendedor, json={
        "monto": 96000,
        "origenes": [{"tipo_origen": "caja", "id_origen": CAJA_PRINCIPAL, "monto": 96000}],
    })
    assert r.status_code == 200, r.text
    id_pago = r.json()["id_pago_compra"]

    r = client.post(f"/api/compras/pagos/{id_pago}/anular", headers=auth_vendedor)
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == "anulado"
    assert r.json()["total_pagado"] == "0.00"

    r = client.post(f"/api/compras/{compra['id_compra']}/devoluciones", headers=auth_vendedor, json={
        "id_almacen": VITRINAS,
        "detalles": [{"id_detalle_compra": detalle_paca["id_detalle_compra"], "cantidad": 1, "motivo": "Dañada"}],
    })
    assert r.status_code == 200, r.text
    assert r.json()["detalles"][0]["cantidad_base"] == 24
    assert selladas(db, catalogo["inventario"], catalogo["six"]) == 4

    r = client.get("/api/compras/reportes/historial-precios", headers=auth_vendedor,
                   params={"id_proveedor": proveedor.id_proveedor})
    assert r.status_code == 200, r.text
    assert {f["presentacion"] for f in r.json()} == {"Paca", "Unidad"}

    assert client.get("/api/compras/", headers=auth_vendedor).status_code == 200
    assert_cajas_consistentes(db)


# ============================================================
# ESTADÍSTICAS
# ============================================================

def test_estadisticas_en_unidades_base(client, db, vendedor, auth_vendedor):
    from app.routers.pos import descontar_stock_carrito
    from app.services import cobros_service
    from app.services.pagos_service import PagoRecibido
    from tests.utilidades import EFECTIVO, item_mesa, mesa

    datos = crear_producto_con_stock(db, stock=100)
    datos["unidad"].imagen = "productos/imagenes/base.png"
    db.flush()

    # 3 unidades + 2 six packs (desde sueltas) = 15 unidades base.
    m = mesa(productos=[
        item_mesa(datos["unidad"], datos["producto"], 3),
        item_mesa(datos["six"], datos["producto"], 2),
    ])
    cobros_service.registrar_venta(
        db, mesa=m, pagos=[PagoRecibido(EFECTIVO, Decimal("28000"))], id_usuario=vendedor.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    )
    db.commit()

    r = client.get("/api/estadisticas/mas_vendidos?limit=200", headers=auth_vendedor)
    assert r.status_code == 200, r.text
    fila = next(f for f in r.json() if f["id_producto"] == datos["producto"].id_producto)
    assert fila["total_vendido"] == 15
    assert fila["ingresos"] == 28000
    assert fila["imagen"] == "productos/imagenes/base.png"

    r = client.get("/api/estadisticas/menos_stock?limit=500", headers=auth_vendedor)
    assert r.status_code == 200, r.text
    fila = next(f for f in r.json() if f["id_producto"] == datos["producto"].id_producto)
    assert fila["stock_actual"] == 100 - 15

    for ruta in ("mas_ingresos", "menos_vendidos"):
        assert client.get(f"/api/estadisticas/{ruta}?limit=5", headers=auth_vendedor).status_code == 200
