"""
Fase 9: permisos por router y correo opcional (REGLAS.md §4).
"""
import uuid

import pytest
from fastapi.routing import APIRoute

from app.core.security import get_current_user, get_current_user_allow_pending
from app.main import app
from tests.conftest import crear_usuario, encabezados_de

# Únicos endpoints públicos permitidos.
RUTAS_PUBLICAS = {
    ("POST", "/register"),
    ("POST", "/login"),
}

DEPENDENCIAS_DE_AUTENTICACION = {get_current_user, get_current_user_allow_pending}


def _exige_autenticacion(dependant) -> bool:
    if dependant.call in DEPENDENCIAS_DE_AUTENTICACION:
        return True
    return any(_exige_autenticacion(sub) for sub in dependant.dependencies)


def _rutas_api():
    for ruta in app.routes:
        if isinstance(ruta, APIRoute):
            for metodo in ruta.methods:
                yield metodo, ruta.path, ruta


def test_ningun_endpoint_queda_sin_autenticacion():
    sin_autenticacion = [
        f"{metodo} {path}"
        for metodo, path, ruta in _rutas_api()
        if (metodo, path) not in RUTAS_PUBLICAS and not _exige_autenticacion(ruta.dependant)
    ]

    assert sin_autenticacion == []


@pytest.mark.parametrize(
    "metodo, ruta",
    [
        ("GET", "/api/pos/mesas"),
        ("GET", "/api/estadisticas/mas_vendidos"),
        ("GET", "/api/inventario/"),
        ("GET", "/api/proveedores/"),
        ("GET", "/api/bolsillos/"),
        ("GET", "/api/bolsillos/total-disponible"),
        ("GET", "/api/compras/"),
        ("GET", "/api/productos/"),
        ("GET", "/api/deudas/"),
    ],
)
def test_endpoints_responden_401_sin_token(client, metodo, ruta):
    assert client.request(metodo, ruta).status_code == 401


@pytest.mark.parametrize(
    "ruta",
    [
        "/api/pos/mesas",
        "/api/inventario/",
        "/api/proveedores/",
        "/api/bolsillos/",
        "/api/terceros/resumen",
        "/api/cajas/",
    ],
)
def test_cliente_no_accede_a_la_operacion(client, cliente_deudor, ruta):
    assert client.get(ruta, headers=encabezados_de(cliente_deudor)).status_code == 403


def test_cliente_consulta_productos_pero_no_los_modifica(client, cliente_deudor):
    encabezados = encabezados_de(cliente_deudor)

    assert client.get("/api/productos/", headers=encabezados).status_code == 200
    assert client.post("/api/productos/categorias", headers=encabezados, json={"nombre": "X"}).status_code == 403


def test_vendedor_opera_pero_no_ajusta_inventario(client, auth_vendedor):
    assert client.get("/api/pos/mesas", headers=auth_vendedor).status_code == 200
    assert client.get("/api/inventario/", headers=auth_vendedor).status_code == 200
    # Ajuste manual de stock: solo administrador.
    assert client.put("/api/inventario/1", headers=auth_vendedor, json={"stock": 5}).status_code == 403


def test_stock_inicial_mayor_que_cero_solo_administrador(client, db, auth_vendedor, auth_admin):
    from tests.utilidades import crear_producto_con_stock

    datos = crear_producto_con_stock(db)
    db.commit()
    cuerpo = {"id_producto": datos["producto"].id_producto, "id_almacen": 1, "stock": 10}

    r = client.post("/api/inventario/", headers=auth_vendedor, json=cuerpo)
    assert r.status_code == 403


# ============================================================
# CORREO OPCIONAL
# ============================================================

def test_registro_publico_sin_correo(client):
    usuario = f"pytest_{uuid.uuid4().hex[:8]}"

    r = client.post(
        "/register",
        data={"nombre": "Cliente sin correo", "usuario": usuario, "contrasena": "ClaveSegura123"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["correo"] is None
    assert r.json()["rol"] == 3


def test_registro_con_correo_invalido_es_rechazado(client):
    r = client.post(
        "/register",
        data={"nombre": "X", "usuario": f"pytest_{uuid.uuid4().hex[:8]}", "contrasena": "Clave12345", "correo": "no-es-correo"},
    )
    assert r.status_code == 400


def test_login_sin_correo_sugiere_agregarlo(client, db):
    usuario = crear_usuario(db, rol=2, nombre="Vendedor sin correo")

    r = client.post("/login", data={"username": usuario.usuario, "password": "ClavePrueba123"})
    assert r.status_code == 200, r.text
    assert r.json()["sugerir_correo"] is True

    con_correo = crear_usuario(db, rol=2, correo=f"{uuid.uuid4().hex[:8]}@ejemplo.com")
    r = client.post("/login", data={"username": con_correo.usuario, "password": "ClavePrueba123"})
    assert r.json()["sugerir_correo"] is False


def test_personal_crea_cliente_sin_correo(client, auth_vendedor):
    r = client.post(
        "/api/usuarios/",
        headers=auth_vendedor,
        json={"nombre": "Cliente fiado", "usuario": f"pytest_{uuid.uuid4().hex[:8]}"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["correo"] is None
    assert r.json()["rol"] == 3


def test_perfil_sin_correo(client, db):
    usuario = crear_usuario(db, rol=3)

    r = client.get("/api/perfil/", headers=encabezados_de(usuario))
    assert r.status_code == 200, r.text
    assert r.json()["correo"] is None
