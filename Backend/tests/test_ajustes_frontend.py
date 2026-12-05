"""
Ajustes del backend autorizados para el frontend (FRONTEND_00, bloque B).
Etapa 1: almacenes (B1.2), estadísticas sin 404 (B1.4), correo vacío en el perfil (B1.5)
y reglas de presentación en /sin_filtro (hallazgo 1).
"""
import uuid
from decimal import Decimal

import pytest

from app.models.almacenes import Almacen
from tests.conftest import crear_usuario, encabezados_de
from tests.utilidades import crear_producto_con_stock


# ---------------------------------------------------------
# B1.2 Almacenes
# ---------------------------------------------------------
def test_listar_almacenes_devuelve_los_activos(client, db, auth_vendedor):
    respuesta = client.get("/api/almacenes/", headers=auth_vendedor)

    assert respuesta.status_code == 200
    datos = respuesta.json()
    activos = db.query(Almacen).filter(Almacen.activo.is_(True)).count()
    assert len(datos) == activos
    assert {"id_almacen", "nombre", "activo"} <= set(datos[0])
    assert all(a["activo"] for a in datos)


def test_almacenes_no_es_para_clientes(client, db):
    cliente = crear_usuario(db, 3)
    respuesta = client.get("/api/almacenes/", headers=encabezados_de(cliente))
    assert respuesta.status_code == 403


# ---------------------------------------------------------
# B1.4 Estadísticas: sin datos no es un error
# ---------------------------------------------------------
@pytest.mark.parametrize("tipo", ["mas_vendidos", "mas_ingresos", "menos_vendidos", "menos_stock"])
def test_estadisticas_responden_lista(client, auth_admin, tipo):
    respuesta = client.get(f"/api/estadisticas/{tipo}?limit=3", headers=auth_admin)
    assert respuesta.status_code == 200
    assert isinstance(respuesta.json(), list)


# ---------------------------------------------------------
# B1.5 Perfil: correo vacío = quitar el correo
# ---------------------------------------------------------
def test_perfil_correo_vacio_quita_el_correo(client, db):
    usuario = crear_usuario(db, 3, correo=f"p{uuid.uuid4().hex[:8]}@prueba.com")
    cabeceras = encabezados_de(usuario)

    respuesta = client.put("/api/perfil/datos", json={"correo": ""}, headers=cabeceras)

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["correo"] is None


def test_perfil_sin_correo_en_el_cuerpo_no_lo_toca(client, db):
    correo = f"p{uuid.uuid4().hex[:8]}@prueba.com"
    usuario = crear_usuario(db, 3, correo=correo)

    respuesta = client.put(
        "/api/perfil/datos", json={"nombre": "Nombre nuevo"}, headers=encabezados_de(usuario)
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["correo"] == correo
    assert respuesta.json()["nombre"] == "Nombre nuevo"


def test_perfil_correo_invalido_se_rechaza(client, db):
    usuario = crear_usuario(db, 3)
    respuesta = client.put("/api/perfil/datos", json={"correo": "no-es-correo"}, headers=encabezados_de(usuario))
    assert respuesta.status_code == 422


# ---------------------------------------------------------
# Hallazgo 1: /sin_filtro expone las reglas de cada presentación
# ---------------------------------------------------------
def test_sin_filtro_incluye_reglas_de_presentacion(client, db, auth_admin):
    datos = crear_producto_con_stock(db)
    db.commit()

    respuesta = client.get("/api/productos/sin_filtro", headers=auth_admin)

    assert respuesta.status_code == 200
    producto = next(p for p in respuesta.json() if p["id_producto"] == datos["producto"].id_producto)
    for presentacion in producto["presentaciones"]:
        assert {
            "id_presentacion_destino",
            "apertura_automatica",
            "descomponer_al_recibir",
            "permite_armar_con_sueltas",
        } <= set(presentacion)


# =========================================================
# Etapa 2: serializador de producto (B1.1 + P7), producto sin código
# obligatorio (B2.1) y registro de movimientos (B1.8)
# =========================================================
from app.models.inventario_presentaciones import InventarioPresentacion  # noqa: E402
from app.models.marcas import Marca  # noqa: E402
from app.models.productos import Producto  # noqa: E402
from tests.utilidades import ID_VITRINA  # noqa: E402


def _con_six_sellados(db, datos, cantidad):
    db.add(InventarioPresentacion(
        id_inventario=datos["inventario"].id_inventario,
        id_producto=datos["producto"].id_producto,
        id_presentacion=datos["six"].id_presentacion,
        cantidad_sellada=cantidad,
    ))
    db.commit()


def _producto_de(respuesta, id_producto):
    return next(p for p in respuesta.json() if p["id_producto"] == id_producto)


def test_detalle_desglosa_stock_por_almacen_y_presentacion(client, db, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=5)
    _con_six_sellados(db, datos, 2)

    producto = _producto_de(client.get("/api/productos/sin_filtro", headers=auth_vendedor), datos["producto"].id_producto)

    # 2 six packs + 5 sueltas = 17 unidades base (decisión A6).
    assert producto["stock_actual"] == 17
    vitrina = next(a for a in producto["stock_por_almacen"] if a["id_almacen"] == ID_VITRINA)
    assert vitrina["sueltas"] == 5 and vitrina["total_base"] == 17
    por_nombre = {p["nombre"]: p for p in producto["presentaciones"]}
    assert por_nombre["Unidad"]["total_presentacion"] == 5
    assert por_nombre["Six pack"]["total_presentacion"] == 2
    assert por_nombre["Six pack"]["existencias"][0]["cantidad"] == 2


def test_bajo_minimo_usa_unidades_base(client, db, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=3)
    datos["producto"].stock_minimo = 10
    db.commit()

    producto = _producto_de(client.get("/api/productos/", headers=auth_vendedor), datos["producto"].id_producto)
    assert producto["bajo_minimo"] is True

    _con_six_sellados(db, datos, 2)  # 3 + 12 = 15 > 10
    producto = _producto_de(client.get("/api/productos/", headers=auth_vendedor), datos["producto"].id_producto)
    assert producto["bajo_minimo"] is False


def test_cliente_recibe_catalogo_reducido(client, db):
    datos = crear_producto_con_stock(db, stock=4)
    datos["six"].permite_venta = False
    db.commit()
    cliente = crear_usuario(db, 3)

    respuesta = client.get("/api/productos/", headers=encabezados_de(cliente))

    assert respuesta.status_code == 200
    producto = _producto_de(respuesta, datos["producto"].id_producto)
    assert "stock_actual" not in producto and "stock_por_almacen" not in producto
    assert [p["nombre"] for p in producto["presentaciones"]] == ["Unidad"]
    assert producto["presentaciones"][0]["disponible"] is True
    assert "codigo_barras" not in producto["presentaciones"][0]


def test_disponible_respeta_las_reglas_de_venta(client, db):
    # Con 4 sueltas, el six pack (que se arma con sueltas) no alcanza.
    datos = crear_producto_con_stock(db, stock=4)
    cliente = crear_usuario(db, 3)

    producto = _producto_de(client.get("/api/productos/", headers=encabezados_de(cliente)), datos["producto"].id_producto)
    disponible = {p["nombre"]: p["disponible"] for p in producto["presentaciones"]}
    assert disponible == {"Unidad": True, "Six pack": False}

    _con_six_sellados(db, datos, 1)
    producto = _producto_de(client.get("/api/productos/", headers=encabezados_de(cliente)), datos["producto"].id_producto)
    assert {p["nombre"]: p["disponible"] for p in producto["presentaciones"]}["Six pack"] is True


def test_sin_filtro_es_solo_para_el_personal(client, db):
    cliente = crear_usuario(db, 3)
    assert client.get("/api/productos/sin_filtro", headers=encabezados_de(cliente)).status_code == 403


def test_detalle_por_id_segun_rol(client, db, auth_vendedor):
    datos = crear_producto_con_stock(db)
    db.commit()
    id_producto = datos["producto"].id_producto
    cliente = crear_usuario(db, 3)

    personal = client.get(f"/api/productos/{id_producto}", headers=auth_vendedor).json()
    publico = client.get(f"/api/productos/{id_producto}", headers=encabezados_de(cliente)).json()

    assert "stock_por_almacen" in personal
    assert "stock_por_almacen" not in publico and publico["presentaciones"]


def _marca_de_prueba(db):
    datos = crear_producto_con_stock(db)
    db.commit()
    return db.query(Marca).filter_by(id_marca=datos["producto"].id_marca).one()


def test_crear_producto_sin_codigo_y_base_no_vendible(client, db, auth_admin):
    marca = _marca_de_prueba(db)

    respuesta = client.post("/api/productos/", headers=auth_admin, data={
        "nombre": f"Cerveza solo six {uuid.uuid4().hex[:6]}",
        "stock_minimo": "0",
        "unidad_medida": "Lata",
        "id_marca": str(marca.id_marca),
        "permite_venta": "false",
    })

    assert respuesta.status_code == 200, respuesta.text
    base = respuesta.json()["presentaciones"][0]
    assert base["es_unidad_base"] and base["nombre"] == "Lata"
    assert base["codigo_barras"] is None
    assert base["permite_venta"] is False
    assert base["precio_venta"] == 0


def test_crear_producto_vendible_exige_precio(client, db, auth_admin):
    marca = _marca_de_prueba(db)

    respuesta = client.post("/api/productos/", headers=auth_admin, data={
        "nombre": f"Sin precio {uuid.uuid4().hex[:6]}",
        "stock_minimo": "0",
        "unidad_medida": "Unidad",
        "id_marca": str(marca.id_marca),
    })

    assert respuesta.status_code == 400


def test_actualizar_producto_cambia_venta_de_la_base(client, db, auth_admin):
    datos = crear_producto_con_stock(db)
    db.commit()
    id_producto = datos["producto"].id_producto

    respuesta = client.put(
        f"/api/productos/{id_producto}",
        headers=auth_admin,
        data={"permite_venta": "false", "codigo_barras": ""},
    )

    assert respuesta.status_code == 200, respuesta.text
    base = next(p for p in respuesta.json()["presentaciones"] if p["es_unidad_base"])
    assert base["permite_venta"] is False and base["codigo_barras"] is None


def test_renombrar_la_base_sincroniza_la_unidad_de_medida(client, db, auth_admin):
    datos = crear_producto_con_stock(db)
    db.commit()
    producto, unidad = datos["producto"], datos["unidad"]

    respuesta = client.put(
        f"/api/productos/{producto.id_producto}/presentaciones/{unidad.id_presentacion}",
        headers=auth_admin,
        data={"nombre": "Lata"},
    )

    assert respuesta.status_code == 200, respuesta.text
    db.expire_all()
    assert db.query(Producto).filter_by(id_producto=producto.id_producto).one().unidad_medida == "Lata"


def test_movimientos_de_inventario_con_filtros(client, db, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=0)
    _con_six_sellados(db, datos, 2)
    id_producto = datos["producto"].id_producto
    nombre_producto = datos["producto"].nombre

    apertura = client.post("/api/inventario/apertura", headers=auth_vendedor, json={
        "id_presentacion": datos["six"].id_presentacion,
        "id_almacen": ID_VITRINA,
        "cantidad": 1,
    })
    assert apertura.status_code == 200, apertura.text

    respuesta = client.get(f"/api/inventario/movimientos?id_producto={id_producto}", headers=auth_vendedor)

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["total"] >= 1
    movimiento = cuerpo["items"][0]
    assert movimiento["tipo"] == "apertura"
    assert movimiento["producto"] == nombre_producto
    assert movimiento["presentacion"] == "Six pack"
    assert movimiento["usuario"]

    # Para el vendedor el consumo propio no es un tipo que exista.
    assert client.get(
        f"/api/inventario/movimientos?id_producto={id_producto}&tipo=consumo_propio", headers=auth_vendedor
    ).status_code == 400

    por_texto = client.get(f"/api/inventario/movimientos?buscar={nombre_producto}", headers=auth_vendedor).json()
    assert any(m["id_producto"] == id_producto for m in por_texto["items"])


def test_vendedor_no_ve_consumo_propio_ni_sus_aperturas(client, db, auth_admin, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=0)
    datos["six"].apertura_automatica = True
    datos["six"].id_presentacion_destino = datos["unidad"].id_presentacion
    _con_six_sellados(db, datos, 1)
    id_producto = datos["producto"].id_producto

    # Sin sueltas: el consumo abre el six pack y descuenta 2 unidades.
    consumo = client.post("/api/inventario/consumo-propio", headers=auth_admin, json={
        "id_presentacion": datos["unidad"].id_presentacion, "id_almacen": ID_VITRINA,
        "cantidad": 2, "motivo": "Prueba de ocultamiento",
    })
    assert consumo.status_code == 200, consumo.text
    # El vendedor no puede registrar consumo propio.
    assert client.post("/api/inventario/consumo-propio", headers=auth_vendedor, json={
        "id_presentacion": datos["unidad"].id_presentacion, "id_almacen": ID_VITRINA, "cantidad": 1, "motivo": "No autorizado",
    }).status_code == 403

    url = f"/api/inventario/movimientos?id_producto={id_producto}"
    tipos_admin = sorted(m["tipo"] for m in client.get(url, headers=auth_admin).json()["items"])
    assert tipos_admin == ["apertura", "consumo_propio"]

    cuerpo_vendedor = client.get(url, headers=auth_vendedor).json()
    assert cuerpo_vendedor["total"] == 0 and cuerpo_vendedor["items"] == []
    assert client.get(f"{url}&tipo=apertura", headers=auth_vendedor).json()["total"] == 0


def test_resumen_de_consumo_propio_solo_administrador(client, db, auth_admin, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=10)
    db.commit()
    for cantidad in (2, 3):
        assert client.post("/api/inventario/consumo-propio", headers=auth_admin, json={
            "id_presentacion": datos["unidad"].id_presentacion, "id_almacen": ID_VITRINA,
            "cantidad": cantidad, "motivo": "Consumo del administrador",
        }).status_code == 200

    respuesta = client.get("/api/inventario/consumo-propio/resumen", headers=auth_admin)
    assert respuesta.status_code == 200, respuesta.text
    fila = next(p for p in respuesta.json()["productos"] if p["id_producto"] == datos["producto"].id_producto)
    assert (fila["unidades"], fila["registros"]) == (5, 2)
    assert (fila["id_presentacion"], fila["presentacion"]) == (datos["unidad"].id_presentacion, "Unidad")
    assert fila["cantidad_presentacion"] == 5 and "imagen" in fila

    assert client.get("/api/inventario/consumo-propio/resumen", headers=auth_vendedor).status_code == 403
    assert client.get(
        "/api/inventario/consumo-propio/resumen?desde=2026-11-10&hasta=2026-11-01", headers=auth_admin
    ).status_code == 400


def test_login_lleva_al_panel_segun_el_rol(client, db):
    destinos = {1: "/admin", 2: "/estadisticas"}
    for rol, destino in destinos.items():
        usuario = crear_usuario(db, rol)
        respuesta = client.post("/login", data={"username": usuario.usuario, "password": "ClavePrueba123"})
        assert respuesta.status_code == 200, respuesta.text
        assert respuesta.json()["redirect"] == destino


def test_movimientos_validan_filtros(client, auth_vendedor):
    assert client.get("/api/inventario/movimientos?tipo=robo", headers=auth_vendedor).status_code == 400
    assert client.get(
        "/api/inventario/movimientos?desde=2026-11-10&hasta=2026-11-01", headers=auth_vendedor
    ).status_code == 400


def test_detalle_del_personal_incluye_disponible(client, db, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=4)
    db.commit()

    producto = _producto_de(client.get("/api/productos/sin_filtro", headers=auth_vendedor), datos["producto"].id_producto)

    assert {p["nombre"]: p["disponible"] for p in producto["presentaciones"]} == {"Unidad": True, "Six pack": False}


# =========================================================
# Etapa 3: POS por id_presentacion (B1.7) e historial de ventas (B1.6)
# =========================================================
import random  # noqa: E402

from app.core.redis import redis_pos  # noqa: E402
from app.routers.pos import descontar_stock_carrito  # noqa: E402
from app.services import cobros_service  # noqa: E402
from app.services.pagos_service import PagoRecibido  # noqa: E402
from tests.utilidades import EFECTIVO, NEQUI, item_mesa, mesa  # noqa: E402


@pytest.fixture
def id_mesa_prueba():
    id_mesa = random.randint(900_000_000, 999_999_999)
    yield id_mesa
    redis_pos.delete(f"pos:mesa:{id_mesa}")


def test_pos_agrega_por_presentacion_sin_codigo(client, db, auth_vendedor, id_mesa_prueba):
    datos = crear_producto_con_stock(db, stock=12)
    datos["six"].codigo_barras = None
    db.commit()

    respuesta = client.post(
        f"/api/pos/mesas/{id_mesa_prueba}/agregar",
        headers=auth_vendedor,
        json={"id_presentacion": datos["six"].id_presentacion, "cantidad": 1},
    )

    assert respuesta.status_code == 200, respuesta.text
    linea = respuesta.json()["productos"][0]
    assert linea["id_presentacion"] == datos["six"].id_presentacion
    assert linea["codigo_barras"] is None


def test_pos_exige_codigo_o_presentacion(client, auth_vendedor, id_mesa_prueba):
    respuesta = client.post(f"/api/pos/mesas/{id_mesa_prueba}/agregar", headers=auth_vendedor, json={"cantidad": 1})
    assert respuesta.status_code == 422


def test_pos_rechaza_presentacion_no_vendible(client, db, auth_vendedor, id_mesa_prueba):
    datos = crear_producto_con_stock(db, stock=12)
    datos["six"].permite_venta = False
    db.commit()

    respuesta = client.post(
        f"/api/pos/mesas/{id_mesa_prueba}/agregar",
        headers=auth_vendedor,
        json={"id_presentacion": datos["six"].id_presentacion},
    )
    assert respuesta.status_code == 404


def _vender(db, usuario, la_mesa, *pagos):
    return cobros_service.registrar_venta(
        db,
        mesa=la_mesa,
        pagos=[PagoRecibido(id_metodo=m, monto=Decimal(str(v))) for m, v in pagos],
        id_usuario=usuario.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    ).venta


def test_historial_de_ventas_lista_y_detalle(client, db, vendedor, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=50)
    la_mesa = mesa(
        productos=[item_mesa(datos["unidad"], datos["producto"], 3)],
        adicionales=[("Botella rota", 1000)],
    )
    venta = _vender(db, vendedor, la_mesa, (NEQUI, 7000))
    db.commit()

    lista = client.get(f"/api/ventas/?buscar={venta.id_venta}", headers=auth_vendedor)

    assert lista.status_code == 200, lista.text
    cuerpo = lista.json()
    assert cuerpo["total"] == 1 and cuerpo["suma_total"] == 7000
    item = cuerpo["items"][0]
    assert item["unidades"] == 3
    assert item["conceptos"] == ["adicional"]
    assert item["usuario"] == vendedor.nombre
    assert sum(p["monto"] for p in item["pagos"]) == 7000

    detalle = client.get(f"/api/ventas/{venta.id_venta}", headers=auth_vendedor)

    assert detalle.status_code == 200, detalle.text
    venta_json = detalle.json()
    assert venta_json["detalles"][0]["producto"] == datos["producto"].nombre
    assert venta_json["detalles"][0]["presentacion"] == "Unidad"
    assert venta_json["conceptos"][0]["descripcion"] == "Botella rota"
    assert venta_json["total_pagado"] == 7000 and venta_json["vueltas"] == 0


def test_historial_busca_por_producto(client, db, vendedor, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=50)
    venta = _vender(db, vendedor, mesa(productos=[item_mesa(datos["unidad"], datos["producto"], 1)]), (EFECTIVO, 2000))
    db.commit()

    cuerpo = client.get(f"/api/ventas/?buscar={datos['producto'].nombre}", headers=auth_vendedor).json()

    assert [v["id_venta"] for v in cuerpo["items"]] == [venta.id_venta]


def test_historial_valida_filtros_y_permisos(client, db, auth_vendedor):
    assert client.get("/api/ventas/?estado=robada", headers=auth_vendedor).status_code == 400
    assert client.get("/api/ventas/?desde=2026-11-10&hasta=2026-11-01", headers=auth_vendedor).status_code == 400
    assert client.get("/api/ventas/999999999", headers=auth_vendedor).status_code == 404
    cliente = crear_usuario(db, 3)
    assert client.get("/api/ventas/", headers=encabezados_de(cliente)).status_code == 403


# =========================================================
# Etapa 4: asociaciones y fusión de usuarios duplicados (B2.2)
# =========================================================
from app.models.deudas import Deuda, EstadoDeuda  # noqa: E402
from app.models.logs import Log  # noqa: E402
from app.models.usuarios import Usuario  # noqa: E402
from app.core.tiempo import ahora_utc  # noqa: E402


def _deuda_de(db, cliente, saldo=5000):
    deuda = Deuda(
        id_usuario=cliente.id_usuario,
        total=Decimal(str(saldo)),
        saldo=Decimal(str(saldo)),
        estado=EstadoDeuda.pendiente,
    )
    db.add(deuda)
    db.commit()
    return deuda


def test_asociaciones_sin_registros_permite_eliminar(client, db, auth_admin):
    cliente = crear_usuario(db, 3)

    cuerpo = client.get(f"/api/usuarios/{cliente.id_usuario}/asociaciones", headers=auth_admin).json()

    assert cuerpo["puede_eliminar"] is True
    assert cuerpo["registros"] == [] and cuerpo["deudas_pendientes"] == 0


def test_asociaciones_con_deuda(client, db, auth_admin):
    cliente = crear_usuario(db, 3)
    _deuda_de(db, cliente, 7000)

    cuerpo = client.get(f"/api/usuarios/{cliente.id_usuario}/asociaciones", headers=auth_admin).json()

    assert cuerpo["puede_eliminar"] is False
    assert cuerpo["solo_deudas_como_cliente"] is True
    assert cuerpo["deudas_pendientes"] == 1 and cuerpo["saldo_pendiente"] == 7000
    assert cuerpo["registros"][0]["descripcion"] == "Deudas como cliente"


def test_fusion_reasigna_deudas_y_elimina_el_duplicado(client, db, auth_admin):
    duplicado = crear_usuario(db, 3)
    real = crear_usuario(db, 3)
    deuda = _deuda_de(db, duplicado)
    id_duplicado = duplicado.id_usuario

    respuesta = client.post(
        f"/api/usuarios/{id_duplicado}/fusionar", headers=auth_admin, json={"id_destino": real.id_usuario}
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["resultado"] == "eliminado"
    assert respuesta.json()["deudas_reasignadas"] == 1
    db.expire_all()
    assert db.query(Deuda).filter_by(id_deuda=deuda.id_deuda).one().id_usuario == real.id_usuario
    assert db.query(Usuario).filter_by(id_usuario=id_duplicado).first() is None


def test_fusion_desactiva_si_quedan_otros_registros(client, db, auth_admin):
    duplicado = crear_usuario(db, 3)
    real = crear_usuario(db, 3)
    _deuda_de(db, duplicado)
    db.add(Log(id_usuario=duplicado.id_usuario, accion="Ingreso", tabla_afectada="usuarios", fecha=ahora_utc()))
    db.commit()

    respuesta = client.post(
        f"/api/usuarios/{duplicado.id_usuario}/fusionar", headers=auth_admin, json={"id_destino": real.id_usuario}
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["resultado"] == "desactivado"
    db.expire_all()
    assert db.query(Usuario).filter_by(id_usuario=duplicado.id_usuario).one().activo is False


def test_fusion_valida_reglas(client, db, auth_admin, auth_vendedor, vendedor):
    cliente = crear_usuario(db, 3)
    otro = crear_usuario(db, 3)
    url = f"/api/usuarios/{cliente.id_usuario}/fusionar"

    assert client.post(url, headers=auth_admin, json={"id_destino": cliente.id_usuario}).status_code == 400
    assert client.post(url, headers=auth_admin, json={"id_destino": vendedor.id_usuario}).status_code == 400
    assert client.post(url, headers=auth_vendedor, json={"id_destino": otro.id_usuario}).status_code == 403
    assert client.get(f"/api/usuarios/{cliente.id_usuario}/asociaciones", headers=auth_vendedor).status_code == 403


# =========================================================
# Etapa 5: pagos en el detalle de la compra (B1.3) y factura (B1.9)
# =========================================================
from app.models.compras import Compra  # noqa: E402
from app.models.detalle_compra import DetalleCompra  # noqa: E402
from app.models.proveedores import Proveedor  # noqa: E402
from app.services import compras_service, dinero_service  # noqa: E402
from app.services.compras_service import OrigenPago  # noqa: E402
from app.services.dinero_service import CAJA_PRINCIPAL  # noqa: E402
from app.utils.file_storage import eliminar_archivo  # noqa: E402


def _compra_de_prueba(db, total=20000):
    datos = crear_producto_con_stock(db, stock=0)
    proveedor = Proveedor(nombre=f"Proveedor pytest {uuid.uuid4().hex[:6]}", activo=True)
    db.add(proveedor)
    db.flush()
    compra = Compra(id_proveedor=proveedor.id_proveedor, total=Decimal(str(total)))
    db.add(compra)
    db.flush()
    db.add(DetalleCompra(
        id_compra=compra.id_compra,
        id_producto=datos["producto"].id_producto,
        id_presentacion=datos["unidad"].id_presentacion,
        factor_conversion=1,
        cantidad_solicitada=10,
        precio_pedido=Decimal(str(total / 10)),
    ))
    db.commit()
    return compra


def test_detalle_de_compra_incluye_pagos(client, db, admin, auth_admin):
    compra = _compra_de_prueba(db)
    dinero_service.registrar_ajuste(db, id_caja=CAJA_PRINCIPAL, monto=50000, id_usuario=admin.id_usuario, motivo="Fondo de prueba")
    pago = compras_service.registrar_pago(
        db, id_compra=compra.id_compra, monto=12000,
        origenes=[OrigenPago("caja", CAJA_PRINCIPAL, Decimal("12000"))],
        id_usuario=admin.id_usuario,
    )
    db.commit()

    cuerpo = client.get(f"/api/compras/{compra.id_compra}", headers=auth_admin).json()

    assert len(cuerpo["pagos"]) == 1
    detalle_pago = cuerpo["pagos"][0]
    assert detalle_pago["id_pago_compra"] == pago.id_pago_compra
    assert detalle_pago["estado"] == "registrado"
    assert detalle_pago["usuario"] == admin.nombre
    assert detalle_pago["origenes"][0]["tipo_origen"] == "caja"
    assert detalle_pago["origenes"][0]["nombre_origen"]

    # El listado no trae los pagos (solo el detalle).
    listado = client.get("/api/compras/", headers=auth_admin).json()
    assert all(c["pagos"] == [] for c in listado)


def test_subir_factura_pdf(client, db, auth_vendedor):
    compra = _compra_de_prueba(db)

    respuesta = client.post(
        f"/api/compras/{compra.id_compra}/factura",
        headers=auth_vendedor,
        files={"archivo": ("factura.pdf", b"%PDF-1.4\n%prueba\n", "application/pdf")},
    )

    assert respuesta.status_code == 200, respuesta.text
    ruta = respuesta.json()["archivo_factura"]
    try:
        assert ruta.startswith("compras/facturas/") and ruta.endswith(".pdf")
    finally:
        eliminar_archivo(ruta)


def test_factura_rechaza_otro_tipo_de_archivo(client, db, auth_vendedor):
    compra = _compra_de_prueba(db)

    respuesta = client.post(
        f"/api/compras/{compra.id_compra}/factura",
        headers=auth_vendedor,
        files={"archivo": ("notas.txt", b"hola", "text/plain")},
    )

    assert respuesta.status_code == 400


# =========================================================
# Etapa 6: libro mayor filtrable y paginado (B2.3)
# =========================================================
from app.services.dinero_service import CAJA_RECARGAS  # noqa: E402


def test_libro_mayor_por_caja_con_nombres_y_reversion(client, db, admin, auth_admin):
    ajuste = dinero_service.registrar_ajuste(
        db, id_caja=CAJA_RECARGAS, monto=1234, id_usuario=admin.id_usuario, motivo="Ajuste de prueba B2.3"
    )
    db.commit()

    cuerpo = client.get(f"/api/cajas/movimientos?id_caja={CAJA_RECARGAS}&tipo=ajuste&limite=5", headers=auth_admin).json()

    item = next(i for i in cuerpo["items"] if i["id_movimiento"] == ajuste.id_movimiento)
    assert item["sentido"] == "entrada"
    assert item["destino_nombre"]
    assert item["usuario"] == admin.nombre
    assert item["reversible"] is True and item["revertido"] is False

    revertir = client.post(
        f"/api/cajas/movimientos/{ajuste.id_movimiento}/revertir", headers=auth_admin, json={"motivo": "Prueba de reversión"}
    )
    assert revertir.status_code == 200, revertir.text

    cuerpo = client.get(f"/api/cajas/movimientos?id_caja={CAJA_RECARGAS}&tipo=ajuste&limite=50", headers=auth_admin).json()
    item = next(i for i in cuerpo["items"] if i["id_movimiento"] == ajuste.id_movimiento)
    assert item["revertido"] is True and item["reversible"] is False


def test_libro_mayor_valida_y_pagina(client, auth_vendedor):
    assert client.get("/api/cajas/movimientos?desde=2026-11-10&hasta=2026-11-01", headers=auth_vendedor).status_code == 400
    cuerpo = client.get("/api/cajas/movimientos?limite=2&pagina=1", headers=auth_vendedor).json()
    assert cuerpo["limite"] == 2 and len(cuerpo["items"]) <= 2


# =========================================================
# P1: envío desde Chance o Recargas a bolsillos (admin y vendedor)
# =========================================================
from app.models.libro_mayor import LibroMayor  # noqa: E402
from app.services import bolsillos_service  # noqa: E402
from app.services.dinero_service import CAJA_CHANCE  # noqa: E402
from tests.utilidades import saldo, vaciar_caja  # noqa: E402


def _caja_con_saldo(db, admin, id_caja, monto):
    vaciar_caja(db, id_caja, admin.id_usuario)
    dinero_service.registrar_ajuste(db, id_caja=id_caja, monto=monto, id_usuario=admin.id_usuario, motivo="Fondo de prueba P1")
    db.commit()


def test_vendedor_envia_de_recargas_a_bolsillos(client, db, admin, auth_vendedor):
    _caja_con_saldo(db, admin, CAJA_RECARGAS, 30000)
    disponible_antes = bolsillos_service.obtener_disponible(db)

    respuesta = client.post("/api/cajas/envio-bolsillos", headers=auth_vendedor, json={
        "id_caja": CAJA_RECARGAS, "monto": 12000, "motivo": "Guardar excedente", "clave_operacion": uuid.uuid4().hex,
    })

    assert respuesta.status_code == 200, respuesta.text
    db.expire_all()
    assert saldo(db, CAJA_RECARGAS) == Decimal("18000")
    assert bolsillos_service.obtener_disponible(db) == disponible_antes + Decimal("12000")
    asiento = db.get(LibroMayor, respuesta.json()["id_movimiento"])
    assert (asiento.tipo_movimiento, asiento.origen_id, asiento.destino_tipo) == ("envio_bolsillos", CAJA_RECARGAS, "disponible_bolsillos")


def test_envio_no_supera_el_saldo_de_la_caja(client, db, admin, auth_admin):
    _caja_con_saldo(db, admin, CAJA_CHANCE, 5000)

    respuesta = client.post("/api/cajas/envio-bolsillos", headers=auth_admin, json={
        "id_caja": CAJA_CHANCE, "monto": 5001, "clave_operacion": uuid.uuid4().hex,
    })

    assert respuesta.status_code == 400
    db.expire_all()
    assert saldo(db, CAJA_CHANCE) == Decimal("5000")


def test_envio_valida_caja_duplicado_y_permisos(client, db, admin, auth_admin):
    _caja_con_saldo(db, admin, CAJA_CHANCE, 10000)
    clave = uuid.uuid4().hex
    url = "/api/cajas/envio-bolsillos"

    assert client.post(url, headers=auth_admin, json={"id_caja": CAJA_PRINCIPAL, "monto": 100, "clave_operacion": clave}).status_code == 400
    assert client.post(url, headers=auth_admin, json={"id_caja": CAJA_CHANCE, "monto": 1000, "clave_operacion": clave}).status_code == 200
    assert client.post(url, headers=auth_admin, json={"id_caja": CAJA_CHANCE, "monto": 1000, "clave_operacion": clave}).status_code == 409
    db.expire_all()
    assert saldo(db, CAJA_CHANCE) == Decimal("9000")

    cliente = crear_usuario(db, 3)
    assert client.post(url, headers=encabezados_de(cliente), json={"id_caja": CAJA_CHANCE, "monto": 100, "clave_operacion": uuid.uuid4().hex}).status_code == 403
