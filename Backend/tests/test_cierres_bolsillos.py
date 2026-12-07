"""
Fase 8: cierres por turno, bolsillos y Redis (REGLAS.md §11 y §12).
Escenarios 10 a 15 de REGLAS.md §15.
"""
from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.core.redis import redis_pos
from app.models.arqueos_caja import ArqueoCaja
from app.models.bolsillo import Bolsillo
from app.models.cajas import Caja
from app.models.cierre_metodos_pago import CierreMetodoPago
from app.models.libro_mayor import LibroMayor
from app.models.proveedores import Proveedor
from app.routers.pos import descontar_stock_carrito
from app.services import bolsillos_service as bolsillos
from app.services import cierres_service as cierres
from app.services import cobros_service
from app.services import terceros_service
from app.services.dinero_service import CAJA_CHANCE, CAJA_PRINCIPAL, CAJA_RECARGAS
from app.services.pagos_service import PagoRecibido
from tests.conftest import encabezados_de
from tests.utilidades import (
    EFECTIVO,
    NEQUI,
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
        db, mesa=la_mesa, pagos=pagos(*lista_pagos), id_usuario=usuario.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    )


def cerrar(db, usuario, turno="manana", **datos):
    return cierres.registrar_cierre(db, turno=turno, id_usuario=usuario.id_usuario, **datos)


def arqueos(db, cierre):
    return {a.id_caja: a for a in db.query(ArqueoCaja).filter_by(id_cierre=cierre.id_cierre).all()}


def metodos(db, cierre):
    return {
        m.id_metodo_pago: (m.total_recibido, m.total_vueltas, m.total)
        for m in db.query(CierreMetodoPago).filter_by(id_cierre=cierre.id_cierre).all()
    }


def crear_tercero_recargas(db):
    existente = terceros_service.obtener_tercero_activo(db, CAJA_RECARGAS)
    if existente:
        return existente
    tercero = Proveedor(nombre="Tercero recargas pytest", id_caja_tercero=CAJA_RECARGAS, activo=True)
    db.add(tercero)
    db.flush()
    return tercero


def preparar_envio(db, admin, monto):
    """Genera disponible en bolsillos con una venta y un cierre nocturno."""
    cerrar(db, admin)
    vender(db, admin, mesa(adicionales=[("Ingreso de prueba", monto)]), (EFECTIVO, monto))
    resultado = cerrar(db, admin, "noche", monto_envio_bolsillos=monto)
    bolsillos.aplicar_cambios_redis(resultado.cambios_redis)
    return resultado.cierre


# ============================================================
# ESCENARIOS 10 A 13: DÍA COMPLETO
# ============================================================

def test_dia_completo_mañana_y_noche(db, admin, vendedor, cliente_deudor, redis_bolsillos_aislado):
    datos = crear_producto_con_stock(db, stock=100)
    tercero = crear_tercero_recargas(db)

    # Cierre base para empezar el día desde un punto conocido.
    base = cerrar(db, admin).cierre
    saldos_inicio = saldos(db)
    disponible_inicio = bolsillos.disponible_db(db)
    bolsillos.reconstruir_redis(db)

    # --- Turno de mañana (ejemplo de REGLAS.md §9 y §15) ---
    vender(db, vendedor, mesa(productos=[item_mesa(datos["unidad"], datos["producto"], 10)], recargas=[10000]),
           (EFECTIVO, 30000))                                                     # P +20.000, R +10.000
    venta_nequi = mesa(productos=[item_mesa(datos["unidad"], datos["producto"], 5)])
    venta_nequi["productos"][0]["precio_unitario"] = 3000
    venta_nequi["productos"][0]["subtotal"] = 15000
    vender(db, vendedor, venta_nequi, (NEQUI, 20000))                              # P +15.000, vuelto 5.000
    deuda = cobros_service.registrar_deuda(
        db, mesa=mesa(productos=[item_mesa(datos["unidad"], datos["producto"], 10)],
                      recargas=[10000], chance=[5000], adicionales=[("Botella", 3000)]),
        id_cliente=cliente_deudor.id_usuario, id_usuario=vendedor.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    ).deuda                                                                        # P -15.000, R +10.000, C +5.000
    cobros_service.registrar_abono(db, id_deuda=deuda.id_deuda, pagos=pagos((EFECTIVO, 20000)),
                                   id_usuario=vendedor.id_usuario)                 # P +20.000
    cobros_service.registrar_abono(db, id_deuda=deuda.id_deuda, pagos=pagos((EFECTIVO, 20000)),
                                   id_usuario=vendedor.id_usuario)                 # P +18.000 (vueltas 2.000)
    terceros_service.registrar_pago_tercero(db, id_proveedor=tercero.id_proveedor, monto=15000,
                                            id_usuario=vendedor.id_usuario)        # R -15.000

    manana = cerrar(db, vendedor, "manana").cierre
    a = arqueos(db, manana)

    assert (a[CAJA_PRINCIPAL].entradas, a[CAJA_PRINCIPAL].salidas) == (Decimal("73000"), Decimal("15000"))
    assert (a[CAJA_RECARGAS].entradas, a[CAJA_RECARGAS].salidas) == (Decimal("20000"), Decimal("15000"))
    assert (a[CAJA_CHANCE].entradas, a[CAJA_CHANCE].salidas) == (Decimal("5000"), Decimal("0"))
    for id_caja in (CAJA_PRINCIPAL, CAJA_RECARGAS, CAJA_CHANCE):
        assert a[id_caja].saldo_apertura == saldos_inicio[id_caja]
        assert a[id_caja].saldo_final == a[id_caja].saldo_cierre == saldos(db)[id_caja]
        assert a[id_caja].efectivo_contado is None

    assert manana.total_enviado_bolsillos == 0
    assert manana.cantidad_a_dejar is None
    assert manana.efectivo_contado_total is None and manana.diferencia_efectivo is None
    assert manana.total_ventas == Decimal("45000")
    assert manana.total_abonos == Decimal("38000")
    assert manana.id_cierre_anterior == base.id_cierre
    assert metodos(db, manana) == {
        EFECTIVO: (Decimal("68000"), Decimal("5000"), Decimal("63000")),
        NEQUI: (Decimal("20000"), Decimal("0"), Decimal("20000")),
    }
    assert manana.entradas_efectivo == Decimal("68000")
    assert manana.salidas_efectivo == Decimal("5000")
    assert manana.efectivo_estimado == manana.efectivo_inicial + Decimal("63000")

    # --- Turno de noche ---
    saldos_noche = saldos(db)
    vender(db, vendedor, mesa(adicionales=[("Ventas noche", 342000)]), (EFECTIVO, 300000), (NEQUI, 42000))
    principal_al_cierre = saldos(db)[CAJA_PRINCIPAL]
    estimado_esperado = manana.efectivo_estimado + Decimal("300000")
    contado = {
        CAJA_PRINCIPAL: estimado_esperado - Decimal("13000") - Decimal("2000"),
        CAJA_RECARGAS: Decimal("8000"),
        CAJA_CHANCE: Decimal("5000"),
    }

    resultado = cerrar(db, vendedor, "noche", monto_envio_bolsillos=400000, efectivo_contado=contado)
    noche = resultado.cierre
    a = arqueos(db, noche)

    # Saldos teóricos de las tres cajas y envío solo desde Principal.
    assert a[CAJA_PRINCIPAL].saldo_apertura == saldos_noche[CAJA_PRINCIPAL]
    assert a[CAJA_PRINCIPAL].saldo_cierre == principal_al_cierre
    assert a[CAJA_PRINCIPAL].enviado_bolsillos == Decimal("400000")
    assert a[CAJA_PRINCIPAL].saldo_final == principal_al_cierre - Decimal("400000")
    assert a[CAJA_RECARGAS].enviado_bolsillos == 0 and a[CAJA_CHANCE].enviado_bolsillos == 0
    assert a[CAJA_RECARGAS].saldo_final == saldos_noche[CAJA_RECARGAS]
    assert noche.cantidad_a_dejar == principal_al_cierre - Decimal("400000")
    assert saldos(db)[CAJA_PRINCIPAL] == principal_al_cierre - Decimal("400000")

    # Conteo por caja (solo efectivo) y diferencia global informativa.
    assert a[CAJA_PRINCIPAL].efectivo_contado == contado[CAJA_PRINCIPAL]
    assert noche.efectivo_estimado == estimado_esperado
    assert noche.efectivo_contado_total == sum(contado.values())
    assert noche.diferencia_efectivo == Decimal("-2000")
    # La diferencia no modifica saldos.
    assert saldos(db)[CAJA_RECARGAS] == saldos_noche[CAJA_RECARGAS]

    # Envío: movimiento permanente en MySQL ligado al cierre y Redis acumulado.
    envio = db.query(LibroMayor).filter_by(tipo_movimiento="envio_bolsillos", referencia_id=noche.id_cierre).one()
    assert envio.monto == Decimal("400000") and envio.destino_tipo == "disponible_bolsillos"
    assert noche.id_movimiento_hasta == envio.id_movimiento
    bolsillos.aplicar_cambios_redis(resultado.cambios_redis)
    assert bolsillos.disponible_db(db) - disponible_inicio == Decimal("400000")
    assert bolsillos.disponible_redis() == bolsillos.disponible_db(db)

    # --- Continuidad: el siguiente cierre parte de los saldos finales ---
    siguiente = cerrar(db, vendedor, "manana").cierre
    a_sig = arqueos(db, siguiente)
    for id_caja in (CAJA_PRINCIPAL, CAJA_RECARGAS, CAJA_CHANCE):
        assert a_sig[id_caja].saldo_apertura == a[id_caja].saldo_final
        assert a_sig[id_caja].entradas == 0 and a_sig[id_caja].salidas == 0
    # Inicial de efectivo = lo contado en la noche.
    assert siguiente.efectivo_inicial == noche.efectivo_contado_total
    assert_cajas_consistentes(db)


def test_cierre_nocturno_sin_conteo(db, admin):
    cerrar(db, admin)
    vender(db, admin, mesa(adicionales=[("Ingreso", 50000)]), (EFECTIVO, 50000))

    noche = cerrar(db, admin, "noche", monto_envio_bolsillos=30000).cierre

    assert noche.efectivo_contado_total is None
    assert noche.diferencia_efectivo is None
    assert all(a.efectivo_contado is None for a in arqueos(db, noche).values())
    assert noche.total_enviado_bolsillos == Decimal("30000")

    # Sin conteo, el inicial del turno siguiente es el estimado.
    siguiente = cerrar(db, admin).cierre
    assert siguiente.efectivo_inicial == noche.efectivo_estimado


# ============================================================
# VALIDACIONES
# ============================================================

def test_manana_no_admite_envio(db, admin):
    with pytest.raises(HTTPException):
        cerrar(db, admin, "manana", monto_envio_bolsillos=1000)


def test_manana_con_conteo_parcial_sin_principal(db, admin):
    cerrar(db, admin)
    manana = cerrar(db, admin, "manana", efectivo_contado={CAJA_RECARGAS: 15000, CAJA_CHANCE: 4000}).cierre

    a = arqueos(db, manana)
    assert a[CAJA_RECARGAS].efectivo_contado == Decimal("15000")
    assert a[CAJA_CHANCE].efectivo_contado == Decimal("4000")
    assert a[CAJA_PRINCIPAL].efectivo_contado is None
    # Sin las tres cajas no hay total ni diferencia global; el turno
    # siguiente arranca con el estimado.
    assert manana.efectivo_contado_total is None and manana.diferencia_efectivo is None
    siguiente = cerrar(db, admin).cierre
    assert siguiente.efectivo_inicial == manana.efectivo_estimado


def test_manana_con_conteo_completo(db, admin):
    cerrar(db, admin)
    manana = cerrar(db, admin, "manana", efectivo_contado={CAJA_PRINCIPAL: 1000, CAJA_RECARGAS: 0, CAJA_CHANCE: 500}).cierre
    assert manana.efectivo_contado_total == Decimal("1500")
    assert manana.diferencia_efectivo == Decimal("1500") - manana.efectivo_estimado


def test_conteo_solo_admite_las_tres_cajas(db, admin):
    with pytest.raises(HTTPException) as error:
        cerrar(db, admin, "noche", efectivo_contado={CAJA_PRINCIPAL: 1000, 99: 0})
    assert error.value.status_code == 400

    with pytest.raises(HTTPException) as error:
        cerrar(db, admin, "noche", efectivo_contado={})
    assert error.value.status_code == 400


def test_envio_exige_saldo_en_principal(db, admin, vendedor, cliente_deudor):
    # Principal queda negativa por una deuda: no puede enviar a bolsillos.
    cerrar(db, admin)
    from tests.utilidades import vaciar_caja
    vaciar_caja(db, CAJA_PRINCIPAL, admin.id_usuario)
    cobros_service.registrar_deuda(
        db, mesa=mesa(recargas=[10000]), id_cliente=cliente_deudor.id_usuario,
        id_usuario=vendedor.id_usuario, descontar_inventario=descontar_stock_carrito,
    )

    with pytest.raises(HTTPException) as error:
        cerrar(db, admin, "noche", monto_envio_bolsillos=1)
    assert error.value.status_code == 400


def test_cierre_rechaza_saldos_inconsistentes(db, admin):
    cerrar(db, admin)
    # Modificación directa del saldo, fuera del servicio de dinero.
    caja = db.get(Caja, CAJA_CHANCE)
    caja.saldo_actual = Decimal(caja.saldo_actual) + Decimal("1000")
    db.flush()

    with pytest.raises(HTTPException) as error:
        cerrar(db, admin)
    assert error.value.status_code == 409


# ============================================================
# ESCENARIOS 14 Y 15: REDIS
# ============================================================

def test_incremento_en_redis_no_se_duplica(db, admin, redis_bolsillos_aislado):
    redis_pos.set(redis_bolsillos_aislado, "0")
    cambio = [bolsillos.CambioDisponible(id_movimiento=987654321, variacion=Decimal("400000"))]

    bolsillos.aplicar_cambios_redis(cambio)
    bolsillos.aplicar_cambios_redis(cambio)   # reintento

    assert bolsillos.disponible_redis() == Decimal("400000")


def test_redis_se_reconstruye_desde_mysql(db, admin, redis_bolsillos_aislado):
    preparar_envio(db, admin, 70000)
    redis_pos.set(redis_bolsillos_aislado, "123.45")   # caché corrupta

    total = bolsillos.reconstruir_redis(db)

    assert total == bolsillos.disponible_db(db)
    assert bolsillos.disponible_redis() == total


def test_obtener_disponible_reconstruye_si_redis_esta_vacio(db, admin, redis_bolsillos_aislado):
    preparar_envio(db, admin, 20000)
    redis_pos.delete(redis_bolsillos_aislado)

    assert bolsillos.obtener_disponible(db) == bolsillos.disponible_db(db)
    assert redis_pos.get(redis_bolsillos_aislado) is not None


# ============================================================
# BOLSILLOS
# ============================================================

def test_distribucion_entre_bolsillos_con_historial(db, admin, vendedor):
    preparar_envio(db, admin, 100000)
    bolsillos.reconstruir_redis(db)
    disponible = bolsillos.disponible_db(db)

    ahorro = Bolsillo(nombre="Ahorro pytest", saldo_actual=0)
    db.add(ahorro)
    db.flush()

    entrada = bolsillos.mover_bolsillo(db, tipo="entrada", id_bolsillo=ahorro.id_bolsillo, monto=60000,
                                       id_usuario=vendedor.id_usuario)
    bolsillos.aplicar_cambios_redis(entrada.cambios_redis)
    salida = bolsillos.mover_bolsillo(db, tipo="salida", id_bolsillo=ahorro.id_bolsillo, monto=10000,
                                      id_usuario=vendedor.id_usuario)
    bolsillos.aplicar_cambios_redis(salida.cambios_redis)
    pago = bolsillos.mover_bolsillo(db, tipo="pago", id_bolsillo=ahorro.id_bolsillo, monto=5000,
                                    id_usuario=vendedor.id_usuario, motivo="Arriendo")
    assert pago.cambios_redis == []

    assert ahorro.saldo_actual == Decimal("45000")
    assert bolsillos.saldo_bolsillo_segun_libro(db, ahorro.id_bolsillo) == Decimal("45000")
    assert bolsillos.disponible_db(db) == disponible - Decimal("60000") + Decimal("10000")
    assert bolsillos.disponible_redis() == bolsillos.disponible_db(db)

    # No se puede asignar más que el disponible ni sacar más que el saldo.
    with pytest.raises(HTTPException):
        bolsillos.mover_bolsillo(db, tipo="entrada", id_bolsillo=ahorro.id_bolsillo,
                                 monto=bolsillos.disponible_db(db) + 1, id_usuario=vendedor.id_usuario)
    with pytest.raises(HTTPException):
        bolsillos.mover_bolsillo(db, tipo="pago", id_bolsillo=ahorro.id_bolsillo, monto=45001,
                                 id_usuario=vendedor.id_usuario)

    # Las cajas no se afectan por movimientos de bolsillos.
    assert_cajas_consistentes(db)


# ============================================================
# HTTP
# ============================================================

def test_flujo_http_cierres_y_bolsillos(client, db, admin, vendedor, auth_admin, auth_vendedor):
    # La clave temporal de Redis parte del disponible real de la base (puede
    # no ser 0 si ya hubo envíos a bolsillos); los incrementos se suman a él.
    bolsillos.reconstruir_redis(db)
    cerrar(db, admin)
    vender(db, vendedor, mesa(adicionales=[("Ingreso", 80000)]), (EFECTIVO, 80000))
    # Conservar la preparación aunque un endpoint haga rollback por error.
    db.commit()

    r = client.get("/api/bolsillos/turno-actual", headers=auth_vendedor)
    assert r.status_code == 200, r.text
    turno = r.json()
    principal = next(c for c in turno["cajas"] if c["id_caja"] == CAJA_PRINCIPAL)
    assert principal["saldo_teorico"] == principal["saldo_actual"]

    r = client.post("/api/bolsillos/cierre-dia", headers=auth_vendedor,
                    json={"turno": "manana", "monto_envio_bolsillos": 1000})
    assert r.status_code == 400

    r = client.post(
        "/api/bolsillos/cierre-dia",
        headers=auth_vendedor,
        json={
            "turno": "noche",
            "monto_envio_bolsillos": 50000,
            "efectivo_contado": {"principal": 1000, "recargas": 0, "chance": 0},
            "observaciones": "Cierre de prueba",
        },
    )
    assert r.status_code == 200, r.text
    cierre = r.json()
    assert cierre["turno"] == "noche"
    assert cierre["total_enviado_bolsillos"] == "50000.00"
    assert len(cierre["cajas"]) == 3
    assert cierre["efectivo"]["contado_total"] == "1000.00"
    assert cierre["efectivo"]["diferencia"] is not None

    r = client.get(f"/api/bolsillos/cierres/{cierre['id_cierre']}", headers=auth_vendedor)
    assert r.status_code == 200 and r.json()["id_cierre"] == cierre["id_cierre"]

    # Bolsillo con saldo inicial tomado del disponible.
    r = client.post("/api/bolsillos/", headers=auth_vendedor, json={"nombre": "Gastos pytest", "saldo_actual": 20000})
    assert r.status_code == 200, r.text
    id_bolsillo = r.json()["id_bolsillo"]

    r = client.get("/api/bolsillos/total-disponible", headers=auth_vendedor)
    assert Decimal(str(r.json()["total"])) == bolsillos.disponible_db(db)

    # Eliminar devuelve el saldo al disponible.
    disponible_antes = bolsillos.disponible_db(db)
    assert client.delete(f"/api/bolsillos/{id_bolsillo}", headers=auth_vendedor).status_code == 200
    assert bolsillos.disponible_db(db) - disponible_antes == Decimal("20000")

    # Ajuste de caja: solo administrador.
    ajuste = {"id_caja": CAJA_PRINCIPAL, "monto": -500, "motivo": "Faltante del conteo", "id_cierre": cierre["id_cierre"]}
    assert client.post("/api/cajas/ajustes", headers=auth_vendedor, json=ajuste).status_code == 403
    r = client.post("/api/cajas/ajustes", headers=auth_admin, json=ajuste)
    assert r.status_code == 200, r.text
    assert r.json()["tipo_movimiento"] == "ajuste"

    r = client.get("/api/cajas/", headers=auth_vendedor)
    assert all(c["coincide"] for c in r.json())

    # Reconstrucción manual: solo administrador.
    assert client.post("/api/bolsillos/total-disponible/reconstruir", headers=auth_vendedor).status_code == 403
    r = client.post("/api/bolsillos/total-disponible/reconstruir", headers=auth_admin)
    assert r.status_code == 200
    assert Decimal(str(r.json()["total"])) == bolsillos.disponible_db(db)


def test_resumen_de_ventas_agrupa_adicionales(client, db, admin, auth_vendedor):
    from app.core.tiempo import hoy_negocio

    vender(db, admin, mesa(adicionales=[("Tinto pytest", 1200), ("3 × Tinto pytest", 3600)]), (EFECTIVO, 4800))
    vender(db, admin, mesa(adicionales=[("  tinto   PYTEST ", 1200), ("Botella rota pytest", 100)]), (EFECTIVO, 1300))

    hoy = hoy_negocio().isoformat()
    r = client.get("/api/bolsillos/cierre-dia", headers=auth_vendedor, params={"desde": hoy, "hasta": hoy})
    assert r.status_code == 200, r.text
    grupos = {g["descripcion"].casefold(): g for g in r.json()["ventas_por_adicional"] if "pytest" in g["descripcion"].casefold()}

    tinto = grupos["tinto pytest"]
    assert (tinto["cantidad"], tinto["registros"], Decimal(str(tinto["total"]))) == (5, 3, Decimal("6000"))
    botella = grupos["botella rota pytest"]
    assert (botella["cantidad"], Decimal(str(botella["total"]))) == (1, Decimal("100"))
