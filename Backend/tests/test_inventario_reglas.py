"""
Fase 12 (backend): reglas de inventario por presentación (REGLAS.md §5).
"""
from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.models.inventario import Inventario
from app.models.inventario_presentaciones import InventarioPresentacion
from app.models.movimientos_inventario import MovimientoInventario
from app.models.presentaciones_producto import PresentacionProducto
from app.routers.pos import descontar_stock_carrito, validar_carrito
from tests.utilidades import crear_producto_con_stock, item_mesa

VITRINAS, BODEGA = 2, 1


def sellar(db, inventario, presentacion, cantidad):
    db.add(InventarioPresentacion(
        id_inventario=inventario.id_inventario, id_producto=presentacion.id_producto,
        id_presentacion=presentacion.id_presentacion, cantidad_sellada=cantidad,
    ))
    db.flush()


def selladas(db, inventario, presentacion):
    fila = db.query(InventarioPresentacion).filter_by(
        id_inventario=inventario.id_inventario, id_presentacion=presentacion.id_presentacion
    ).first()
    return fila.cantidad_sellada if fila else 0


@pytest.fixture
def cigarrillos(db):
    """Paquete (150) -> medio (15) -> cigarrillo (1). Ambos se abren solos."""
    datos = crear_producto_con_stock(db, stock=0, precio_unidad=500)
    unidad = datos["unidad"]
    medio = PresentacionProducto(
        id_producto=unidad.id_producto, nombre="Medio", cantidad_base=15, precio_venta=Decimal("6000"),
        id_presentacion_destino=unidad.id_presentacion, apertura_automatica=True,
    )
    db.add(medio)
    db.flush()
    paquete = PresentacionProducto(
        id_producto=unidad.id_producto, nombre="Paquete", cantidad_base=150, precio_venta=Decimal("55000"),
        id_presentacion_destino=medio.id_presentacion, apertura_automatica=True,
    )
    db.add(paquete)
    db.flush()
    datos.update(medio=medio, paquete=paquete)
    return datos


def test_six_pack_sin_apertura_automatica_no_se_abre_solo(db, vendedor):
    datos = crear_producto_con_stock(db, stock=0)
    sellar(db, datos["inventario"], datos["six"], 2)

    with pytest.raises(HTTPException) as error:
        validar_carrito(db, [item_mesa(datos["unidad"], datos["producto"], 1)])
    assert error.value.status_code == 400


def test_cigarrillos_se_abren_en_cascada(db, vendedor, cigarrillos):
    inventario = cigarrillos["inventario"]
    sellar(db, inventario, cigarrillos["paquete"], 1)

    descontar_stock_carrito(db, [item_mesa(cigarrillos["unidad"], cigarrillos["producto"], 3)],
                            vendedor.id_usuario, "Venta de prueba")

    db.refresh(inventario)
    assert selladas(db, inventario, cigarrillos["paquete"]) == 0
    assert selladas(db, inventario, cigarrillos["medio"]) == 9
    assert inventario.stock == 12
    aperturas = db.query(MovimientoInventario).filter_by(id_producto=inventario.id_producto, tipo="apertura").all()
    assert sorted((a.cantidad_presentacion, a.cantidad_destino) for a in aperturas) == [(1, 10), (1, 15)]


def test_vender_un_medio_abre_un_paquete(db, vendedor, cigarrillos):
    inventario = cigarrillos["inventario"]
    sellar(db, inventario, cigarrillos["paquete"], 1)

    descontar_stock_carrito(db, [item_mesa(cigarrillos["medio"], cigarrillos["producto"], 2)],
                            vendedor.id_usuario, "Venta de prueba")

    assert selladas(db, inventario, cigarrillos["medio"]) == 8
    assert selladas(db, inventario, cigarrillos["paquete"]) == 0


def test_armar_con_sueltas_solo_si_esta_permitido(db, vendedor):
    datos = crear_producto_con_stock(db, stock=100)
    datos["six"].permite_armar_con_sueltas = False
    db.flush()

    with pytest.raises(HTTPException):
        validar_carrito(db, [item_mesa(datos["six"], datos["producto"], 1)])

    datos["six"].permite_armar_con_sueltas = True
    db.flush()
    validar_carrito(db, [item_mesa(datos["six"], datos["producto"], 1)])


def test_apertura_manual_y_consumo_propio(client, db, admin, auth_admin, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=0)
    sellar(db, datos["inventario"], datos["six"], 2)
    db.commit()

    r = client.post("/api/inventario/apertura", headers=auth_vendedor,
                    json={"id_presentacion": datos["six"].id_presentacion, "id_almacen": VITRINAS, "cantidad": 1})
    assert r.status_code == 200, r.text
    assert r.json()["stock"] == 6

    cuerpo = {"id_presentacion": datos["unidad"].id_presentacion, "id_almacen": VITRINAS, "cantidad": 2, "motivo": "Consumo del dueño"}
    assert client.post("/api/inventario/consumo-propio", headers=auth_vendedor, json=cuerpo).status_code == 403
    r = client.post("/api/inventario/consumo-propio", headers=auth_admin, json=cuerpo)
    assert r.status_code == 200, r.text
    assert r.json()["stock"] == 4
    assert db.query(MovimientoInventario).filter_by(id_producto=datos["producto"].id_producto, tipo="consumo_propio").count() == 1


def test_transferencia_y_ajuste_de_selladas(client, db, auth_admin, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=0)
    sellar(db, datos["inventario"], datos["six"], 3)
    db.commit()

    r = client.put("/api/inventario/transferir-stock", headers=auth_vendedor, json={
        "id_producto": datos["producto"].id_producto, "id_almacen_origen": VITRINAS,
        "id_almacen_destino": BODEGA, "cantidad": 2, "id_presentacion": datos["six"].id_presentacion,
    })
    assert r.status_code == 200, r.text
    assert selladas(db, datos["inventario"], datos["six"]) == 1
    bodega = db.query(Inventario).filter_by(id_producto=datos["producto"].id_producto, id_almacen=BODEGA).one()
    assert selladas(db, bodega, datos["six"]) == 2

    ajuste = {"id_presentacion": datos["six"].id_presentacion, "id_almacen": VITRINAS, "cantidad_sellada": 5, "motivo": "Conteo físico"}
    assert client.put("/api/inventario/selladas", headers=auth_vendedor, json=ajuste).status_code == 403
    r = client.put("/api/inventario/selladas", headers=auth_admin, json=ajuste)
    assert r.status_code == 200, r.text
    assert selladas(db, datos["inventario"], datos["six"]) == 5


def test_validacion_de_reglas_de_presentacion(client, db, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=0)
    db.commit()
    url = f"/api/productos/{datos['producto'].id_producto}/presentaciones"

    # Apertura automática sin destino.
    r = client.post(url, headers=auth_vendedor, data={"nombre": "Caja", "cantidad_base": 24, "precio_venta": 1, "apertura_automatica": "true"})
    assert r.status_code == 400

    # Destino no divisible (24 / ... six = 6 sí; 20 no).
    r = client.post(url, headers=auth_vendedor, data={"nombre": "Caja 20", "cantidad_base": 20, "precio_venta": 1,
                                                       "id_presentacion_destino": datos["six"].id_presentacion})
    assert r.status_code == 400

    r = client.post(url, headers=auth_vendedor, data={
        "nombre": "Paca", "cantidad_base": 24, "precio_venta": 40000, "permite_venta": "false",
        "id_presentacion_destino": datos["six"].id_presentacion, "descomponer_al_recibir": "true",
    })
    assert r.status_code == 200, r.text
    assert r.json()["descomponer_al_recibir"] is True
    assert r.json()["id_presentacion_destino"] == datos["six"].id_presentacion

    # La unidad base no cambia su equivalencia.
    r = client.put(f"{url}/{datos['unidad'].id_presentacion}", headers=auth_vendedor, data={"cantidad_base": 2})
    assert r.status_code == 400
