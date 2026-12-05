"""
Gastos desde la caja Principal (REGLAS.md §8.9).
"""
from decimal import Decimal

from app.models.gastos import Gasto
from app.models.libro_mayor import LibroMayor
from app.routers.pos import descontar_stock_carrito
from app.services import cierres_service as cierres
from app.services import cobros_service
from app.services.dinero_service import CAJA_PRINCIPAL
from app.services.efectivo_service import calcular_efectivo_estimado
from app.services.pagos_service import PagoRecibido
from tests.utilidades import EFECTIVO, NEQUI, assert_cajas_consistentes, mesa, saldo


def vender_en_efectivo(db, usuario, monto):
    cobros_service.registrar_venta(
        db,
        mesa=mesa(adicionales=[("Ingreso de prueba", monto)]),
        pagos=[PagoRecibido(id_metodo=EFECTIVO, monto=Decimal(str(monto)))],
        id_usuario=usuario.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    )


def cerrar(db, usuario, turno="manana"):
    return cierres.registrar_cierre(db, turno=turno, id_usuario=usuario.id_usuario).cierre


def turno_con_efectivo(db, admin, monto):
    """Abre un turno nuevo (cierre previo) y entra 'monto' en efectivo."""
    cerrar(db, admin)
    vender_en_efectivo(db, admin, monto)
    return calcular_efectivo_estimado(db).estimado


def gasto(client, encabezados, **datos):
    cuerpo = {"descripcion": "Almuerzo", "monto": 12000, "id_metodo": EFECTIVO, **datos}
    return client.post("/api/gastos", headers=encabezados, json=cuerpo)


def test_gasto_en_efectivo_resta_principal_y_efectivo(client, db, admin, auth_vendedor):
    estimado_antes = turno_con_efectivo(db, admin, 50000)
    principal_antes = saldo(db, CAJA_PRINCIPAL)

    r = gasto(client, auth_vendedor, descripcion="  Almuerzo: 3 empanadas  ", clave_operacion="gasto-prueba-1")
    assert r.status_code == 200, r.text
    datos = r.json()
    assert datos["descripcion"] == "Almuerzo: 3 empanadas"
    assert datos["estado"] == "activo" and datos["es_efectivo"] is True and datos["metodo"] == "Efectivo"

    assert saldo(db, CAJA_PRINCIPAL) == principal_antes - 12000
    assert calcular_efectivo_estimado(db).estimado == estimado_antes - 12000

    movimiento = db.get(LibroMayor, datos["id_movimiento"])
    assert movimiento.tipo_movimiento == "gasto"
    assert (movimiento.origen_tipo, movimiento.origen_id, movimiento.destino_tipo) == ("caja", CAJA_PRINCIPAL, "gasto")
    assert (movimiento.referencia_tipo, movimiento.referencia_id) == ("gasto", datos["id_gasto"])

    # Reintento con la misma clave: no se registra dos veces.
    assert gasto(client, auth_vendedor, clave_operacion="gasto-prueba-1").status_code == 409
    assert saldo(db, CAJA_PRINCIPAL) == principal_antes - 12000

    cierre = cerrar(db, admin)
    assert cierre.total_gastos == Decimal("12000")
    assert cierre.salidas_efectivo == Decimal("12000")
    assert cierre.efectivo_estimado == estimado_antes - 12000
    assert_cajas_consistentes(db)


def test_gasto_con_otro_metodo_no_toca_el_efectivo(client, db, admin, auth_vendedor):
    estimado_antes = turno_con_efectivo(db, admin, 30000)
    principal_antes = saldo(db, CAJA_PRINCIPAL)

    r = gasto(client, auth_vendedor, descripcion="Sándwiches", monto=8000, id_metodo=NEQUI)
    assert r.status_code == 200, r.text
    assert r.json()["es_efectivo"] is False

    assert saldo(db, CAJA_PRINCIPAL) == principal_antes - 8000
    assert calcular_efectivo_estimado(db).estimado == estimado_antes

    cierre = cerrar(db, admin)
    assert cierre.total_gastos == Decimal("8000")
    assert cierre.salidas_efectivo == 0


def test_gasto_en_efectivo_exige_efectivo_suficiente(client, db, admin, auth_vendedor):
    estimado = turno_con_efectivo(db, admin, 5000)

    r = gasto(client, auth_vendedor, monto=float(estimado + 1))
    assert r.status_code == 400
    assert "Efectivo insuficiente" in r.json()["detail"]
    assert db.query(Gasto).filter(Gasto.monto == estimado + 1).count() == 0


def test_validaciones_del_gasto(client, db, admin, auth_vendedor, auth_admin):
    turno_con_efectivo(db, admin, 20000)
    assert gasto(client, auth_vendedor, descripcion="").status_code == 422
    assert gasto(client, auth_vendedor, monto=0).status_code == 422
    assert gasto(client, auth_vendedor, id_metodo=999999).status_code == 400
    # Solo espacios: el servicio rechaza la descripción vacía.
    assert gasto(client, auth_admin, descripcion="   ").status_code == 400


def test_anular_gasto_solo_admin_y_devuelve_el_dinero(client, db, admin, auth_admin, auth_vendedor):
    estimado_antes = turno_con_efectivo(db, admin, 40000)
    principal_antes = saldo(db, CAJA_PRINCIPAL)

    id_gasto = gasto(client, auth_vendedor, monto=10000).json()["id_gasto"]

    r = client.post(f"/api/gastos/{id_gasto}/anular", headers=auth_vendedor, json={"motivo": "Se registró mal"})
    assert r.status_code == 403

    r = client.post(f"/api/gastos/{id_gasto}/anular", headers=auth_admin, json={"motivo": "Se registró mal"})
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == "anulado" and r.json()["motivo_anulacion"] == "Se registró mal"

    assert saldo(db, CAJA_PRINCIPAL) == principal_antes
    assert calcular_efectivo_estimado(db).estimado == estimado_antes

    r = client.post(f"/api/gastos/{id_gasto}/anular", headers=auth_admin, json={"motivo": "Otra vez"})
    assert r.status_code == 400

    cierre = cerrar(db, admin)
    assert cierre.total_gastos == 0
    assert cierre.efectivo_estimado == estimado_antes
    assert_cajas_consistentes(db)


def test_anular_gasto_de_un_turno_ya_cerrado(client, db, admin, auth_admin, auth_vendedor):
    turno_con_efectivo(db, admin, 40000)
    id_gasto = gasto(client, auth_vendedor, monto=7000).json()["id_gasto"]

    cierre = cerrar(db, admin)
    assert cierre.total_gastos == Decimal("7000")

    # Al anular en el turno siguiente, el efectivo vuelve en ese turno y
    # el cierre anterior conserva su total.
    estimado = calcular_efectivo_estimado(db).estimado
    assert client.post(f"/api/gastos/{id_gasto}/anular", headers=auth_admin, json={"motivo": "Error"}).status_code == 200
    assert calcular_efectivo_estimado(db).estimado == estimado + 7000

    siguiente = cerrar(db, admin)
    assert siguiente.total_gastos == 0
    db.refresh(cierre)
    assert cierre.total_gastos == Decimal("7000")
    assert_cajas_consistentes(db)


def test_listado_de_gastos_con_totales(client, db, admin, auth_admin, auth_vendedor):
    turno_con_efectivo(db, admin, 50000)
    gasto(client, auth_vendedor, descripcion="Almuerzo pytest-lista", monto=12000)
    gasto(client, auth_vendedor, descripcion="Empanadas pytest-lista", monto=3000, id_metodo=NEQUI)
    anulado = gasto(client, auth_vendedor, descripcion="Gaseosa pytest-lista", monto=2500).json()["id_gasto"]
    client.post(f"/api/gastos/{anulado}/anular", headers=auth_admin, json={"motivo": "Error"})

    r = client.get("/api/gastos", headers=auth_vendedor, params={"buscar": "pytest-lista"})
    assert r.status_code == 200, r.text
    datos = r.json()
    assert datos["total"] == 3
    # Los anulados aparecen en la lista, pero no suman.
    assert Decimal(str(datos["total_monto"])) == Decimal("15000")
    assert {m["id_metodo"]: Decimal(str(m["total"])) for m in datos["por_metodo"]} == {
        EFECTIVO: Decimal("12000"),
        NEQUI: Decimal("3000"),
    }

    r = client.get("/api/gastos", headers=auth_vendedor, params={"buscar": "pytest-lista", "estado": "anulado"})
    assert [g["id_gasto"] for g in r.json()["items"]] == [anulado]


def test_gastos_requieren_personal(client, cliente_deudor):
    from tests.conftest import encabezados_de

    encabezados = encabezados_de(cliente_deudor)
    assert client.get("/api/gastos", headers=encabezados).status_code == 403
    assert gasto(client, encabezados).status_code == 403
