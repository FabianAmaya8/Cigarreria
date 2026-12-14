"""
Sincronización entre dispositivos (PLAN_OFFLINE.md, fase A1).

Las sesiones normales de las pruebas (fixture `db`) trabajan con SAVEPOINT y
nunca confirman la transacción principal, por lo que no disparan after_commit.
Para probar los avisos se usa `db_sync`: una sesión de SessionLocal (con los
eventos registrados) unida a una transacción externa que se revierte siempre.

Redis: cada prueba usa claves y canal propios (`pytest:sync:<sufijo>:`), por el
fixture automático `redis_sincronizacion_aislado` de conftest.py.
"""
import json
import threading
import uuid
from decimal import Decimal

import pytest
from sqlalchemy import text

from app.core import sincronizacion
from app.core.redis import redis_pos
from app.database import Base, SessionLocal, engine, get_db
from app.main import app
from app.models.proveedores import Proveedor
from app.routers import pos as router_pos
from app.routers import sincronizacion as router_sincronizacion
from app.routers.pos import descontar_stock_carrito
from app.services import cobros_service
from app.services.pagos_service import PagoRecibido
from tests.conftest import crear_usuario, encabezados_de
from tests.utilidades import NEQUI, crear_producto_con_stock, item_mesa, mesa


# ============================================================
# FIXTURES
# ============================================================

@pytest.fixture
def db_sync():
    """
    commit() del código solo cierra la transacción de la sesión (la externa
    sigue abierta y se revierte al final). Un rollback() sí revierte también
    la externa: no usar esta sesión para escribir después de un rollback.
    """
    conexion = engine.connect()
    transaccion_externa = conexion.begin()
    sesion = SessionLocal(bind=conexion)
    try:
        yield sesion
    finally:
        sesion.close()
        if transaccion_externa.is_active:
            transaccion_externa.rollback()
        conexion.close()


@pytest.fixture
def client_sync(db_sync, client):
    """Cliente HTTP cuyos endpoints usan la sesión con eventos."""

    def _get_db_prueba():
        yield db_sync

    app.dependency_overrides[get_db] = _get_db_prueba
    yield client


@pytest.fixture
def canal():
    """Suscripción al canal de pruebas; devuelve una función que lee los avisos."""
    pubsub = redis_pos.pubsub()
    pubsub.subscribe(sincronizacion.CANAL)
    pubsub.get_message(timeout=1)  # confirmación de la suscripción

    def leer():
        avisos = []
        while True:
            mensaje = pubsub.get_message(ignore_subscribe_messages=True, timeout=0.3)
            if not mensaje:
                return avisos
            avisos.append(json.loads(mensaje["data"]))

    try:
        yield leer
    finally:
        pubsub.close()


def _version(dominio: str) -> int:
    return int(redis_pos.get(sincronizacion.PREFIJO_VERSION + dominio) or 0)


def _proveedor(nombre=None) -> Proveedor:
    return Proveedor(nombre=nombre or f"Proveedor pytest {uuid.uuid4().hex[:8]}", activo=True)


# ============================================================
# CORRESPONDENCIA TABLAS → DOMINIOS
# ============================================================

def test_todas_las_tablas_tienen_dominio():
    faltan = set(Base.metadata.tables) - set(sincronizacion.DOMINIOS_POR_TABLA)
    assert not faltan, f"Agregar a DOMINIOS_POR_TABLA: {sorted(faltan)}"


def test_tabla_desconocida_avisa_general():
    assert sincronizacion.dominios_de_tablas({"tabla_nueva"}) == {"general"}


def test_cliente_solo_recibe_sus_dominios():
    visibles = sincronizacion.dominios_visibles(3)
    assert "deudas" in visibles and "productos" in visibles
    assert "finanzas" not in visibles and "usuarios" not in visibles
    assert sincronizacion.dominios_visibles(2) == frozenset(sincronizacion.DOMINIOS)


# ============================================================
# EVENTOS DE LA SESIÓN
# ============================================================

def test_commit_incrementa_version_y_publica(db_sync, canal):
    db_sync.add(_proveedor())
    db_sync.commit()

    assert _version("proveedores") == 1
    avisos = canal()
    assert len(avisos) == 1
    assert avisos[0]["versiones"] == {"proveedores": 1}
    assert avisos[0]["epoca"] == redis_pos.get(sincronizacion.CLAVE_EPOCA)


def test_rollback_no_avisa(db_sync, canal):
    db_sync.add(_proveedor())
    db_sync.flush()
    db_sync.rollback()

    assert _version("proveedores") == 0
    assert canal() == []


def test_objeto_sin_cambios_no_avisa(db_sync, canal):
    proveedor = _proveedor()
    db_sync.add(proveedor)
    db_sync.commit()
    canal()

    proveedor.nombre = proveedor.nombre  # mismo valor: no hay cambio real
    db_sync.commit()

    assert _version("proveedores") == 1
    assert canal() == []


def test_actualizacion_masiva_avisa(db_sync, canal):
    proveedor = _proveedor()
    db_sync.add(proveedor)
    db_sync.commit()
    canal()

    db_sync.query(Proveedor).filter(Proveedor.id_proveedor == proveedor.id_proveedor).update(
        {Proveedor.observaciones: "pytest"}, synchronize_session=False
    )
    db_sync.commit()

    assert _version("proveedores") == 2
    assert canal()[0]["versiones"] == {"proveedores": 2}


def test_venta_avisa_ventas_inventario_y_finanzas(db_sync, canal):
    vendedor = crear_usuario(db_sync, rol=2)
    datos = crear_producto_con_stock(db_sync, stock=20)
    db_sync.commit()
    canal()

    cobros_service.registrar_venta(
        db_sync,
        mesa=mesa(productos=[item_mesa(datos["unidad"], datos["producto"], 2)]),
        pagos=[PagoRecibido(id_metodo=NEQUI, monto=Decimal("4000"))],
        id_usuario=vendedor.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    )
    db_sync.commit()

    avisos = canal()
    assert len(avisos) == 1, "Una transacción debe producir un solo aviso"
    assert {"ventas", "inventario", "finanzas"} <= set(avisos[0]["versiones"])


def test_endpoint_que_escribe_avisa(client_sync, db_sync, canal):
    admin = crear_usuario(db_sync, rol=1)
    canal()

    respuesta = client_sync.post(
        "/api/proveedores/",
        headers=encabezados_de(admin),
        json={"nombre": f"Proveedor pytest {uuid.uuid4().hex[:8]}"},
    )

    assert respuesta.status_code == 200, respuesta.text
    assert "proveedores" in canal()[0]["versiones"]


def test_redis_caido_no_rompe_el_commit(db_sync, monkeypatch):
    class RedisCaido:
        def __getattr__(self, nombre):
            def fallar(*args, **kwargs):
                raise ConnectionError("Redis no disponible")
            return fallar

    monkeypatch.setattr(sincronizacion, "redis_pos", RedisCaido())
    proveedor = _proveedor()
    db_sync.add(proveedor)
    db_sync.commit()

    assert db_sync.get(Proveedor, proveedor.id_proveedor) is not None


def test_las_pruebas_no_dejan_datos():
    # db_sync usa una transacción externa revertida: nada queda guardado.
    with engine.connect() as conexion:
        cantidad = conexion.execute(
            text("SELECT COUNT(*) FROM proveedores WHERE nombre LIKE 'Proveedor pytest %'")
        ).scalar()
    assert cantidad == 0


# ============================================================
# MESAS DEL POS (SOLO REDIS)
# ============================================================

def test_guardar_y_borrar_mesa_avisan_pos(canal):
    clave = f"pytest:mesa:{uuid.uuid4().hex[:8]}"
    try:
        router_pos.guardar_mesa_redis(clave, router_pos.completar_mesa({"id_mesa": 999}))
        router_pos.borrar_mesa_redis(clave)
    finally:
        redis_pos.delete(clave)

    assert _version("pos") == 2
    assert [a["versiones"] for a in canal()] == [{"pos": 1}, {"pos": 2}]


# ============================================================
# /versiones
# ============================================================

def test_versiones_por_rol(client, db, auth_vendedor):
    sincronizacion.notificar_dominios(["inventario", "finanzas"])

    personal = client.get("/api/sincronizacion/versiones", headers=auth_vendedor)
    assert personal.status_code == 200, personal.text
    cuerpo = personal.json()
    assert set(cuerpo["versiones"]) == set(sincronizacion.DOMINIOS)
    assert cuerpo["versiones"]["inventario"] == 1 and cuerpo["versiones"]["ventas"] == 0

    cliente = crear_usuario(db, rol=3)
    del_cliente = client.get("/api/sincronizacion/versiones", headers=encabezados_de(cliente)).json()
    assert set(del_cliente["versiones"]) == set(sincronizacion.DOMINIOS_CLIENTE)
    assert del_cliente["epoca"] == cuerpo["epoca"]


def test_versiones_exige_sesion(client):
    assert client.get("/api/sincronizacion/versiones").status_code == 401
    assert client.get("/api/sincronizacion/eventos").status_code == 401


def test_epoca_cambia_si_redis_se_vacia():
    primera = sincronizacion.obtener_estado()["epoca"]
    assert sincronizacion.obtener_estado()["epoca"] == primera

    redis_pos.delete(sincronizacion.CLAVE_EPOCA)

    assert sincronizacion.obtener_estado()["epoca"] != primera


# ============================================================
# /eventos (SSE)
# ============================================================

def _leer_flujo(client, headers, dominios_a_publicar, monkeypatch):
    monkeypatch.setattr(router_sincronizacion, "DURACION_MAXIMA_S", 1.5)
    monkeypatch.setattr(router_sincronizacion, "INTERVALO_PING_S", 0.4)
    monkeypatch.setattr(router_sincronizacion, "ESPERA_MENSAJE_S", 0.1)

    temporizador = threading.Timer(0.5, sincronizacion.notificar_dominios, args=(dominios_a_publicar,))
    temporizador.start()
    try:
        respuesta = client.get("/api/sincronizacion/eventos", headers=headers)
    finally:
        temporizador.cancel()
    return respuesta


def _eventos(texto: str) -> list:
    eventos = []
    for bloque in texto.split("\n\n"):
        nombre = datos = None
        for linea in bloque.splitlines():
            if linea.startswith("event: "):
                nombre = linea[len("event: "):]
            elif linea.startswith("data: "):
                datos = json.loads(linea[len("data: "):])
        if nombre:
            eventos.append((nombre, datos))
    return eventos


def test_flujo_envia_estado_cambios_y_ping(client, auth_vendedor, monkeypatch):
    respuesta = _leer_flujo(client, auth_vendedor, ["inventario"], monkeypatch)

    assert respuesta.status_code == 200
    assert respuesta.headers["content-type"].startswith("text/event-stream")
    assert respuesta.headers["cache-control"] == "no-cache"
    assert respuesta.text.startswith("retry: 3000\n")
    assert ": ping" in respuesta.text

    eventos = _eventos(respuesta.text)
    assert eventos[0][0] == "estado"
    assert eventos[0][1]["versiones"]["inventario"] == 0
    cambios = [datos for nombre, datos in eventos if nombre == "cambios"]
    assert cambios == [{"epoca": eventos[0][1]["epoca"], "versiones": {"inventario": 1}}]


def test_flujo_del_cliente_filtra_dominios(client, db, monkeypatch):
    cliente = crear_usuario(db, rol=3)

    respuesta = _leer_flujo(client, encabezados_de(cliente), ["finanzas", "deudas"], monkeypatch)

    cambios = [datos for nombre, datos in _eventos(respuesta.text) if nombre == "cambios"]
    assert [c["versiones"] for c in cambios] == [{"deudas": 1}]


def test_flujo_omite_avisos_ajenos_al_rol(client, db, monkeypatch):
    cliente = crear_usuario(db, rol=3)

    respuesta = _leer_flujo(client, encabezados_de(cliente), ["finanzas"], monkeypatch)

    assert [n for n, _ in _eventos(respuesta.text)] == ["estado"]


# ============================================================
# HISTORIAL DE VENTAS CON DETALLE (recibos sin conexión)
# ============================================================

def test_lista_de_ventas_con_detalle(client, db, vendedor, auth_vendedor):
    datos = crear_producto_con_stock(db, stock=30)
    venta = cobros_service.registrar_venta(
        db,
        mesa=mesa(productos=[item_mesa(datos["unidad"], datos["producto"], 3)], adicionales=[("Hielo", 500)]),
        pagos=[PagoRecibido(id_metodo=NEQUI, monto=Decimal("6500"))],
        id_usuario=vendedor.id_usuario,
        descontar_inventario=descontar_stock_carrito,
    ).venta
    db.commit()

    sin_detalle = client.get(f"/api/ventas/?buscar={venta.id_venta}", headers=auth_vendedor).json()
    assert sin_detalle["items"][0]["detalle"] is None

    con_detalle = client.get(
        f"/api/ventas/?buscar={venta.id_venta}&incluir_detalle=true", headers=auth_vendedor
    )
    assert con_detalle.status_code == 200, con_detalle.text
    detalle_en_lista = con_detalle.json()["items"][0]["detalle"]

    individual = client.get(f"/api/ventas/{venta.id_venta}", headers=auth_vendedor).json()
    assert detalle_en_lista == individual
    assert detalle_en_lista["usuario"] == vendedor.nombre
    assert detalle_en_lista["detalles"][0]["cantidad"] == 3
