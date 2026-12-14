"""
Fase B1 (PLAN_OFFLINE.md): dispositivos, idempotencia, proveedores duplicados y
conflictos de edición para las operaciones hechas sin conexión.
"""
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.core import sincronizacion
from app.models.compras import Compra
from app.models.dispositivos import Dispositivo
from app.models.proveedores import Proveedor
from tests.conftest import crear_usuario
from tests.utilidades import crear_producto_con_stock


def cabeceras_dispositivo(identificador=None, plataforma="android", version="26.12.100"):
    return {
        "X-Id-Dispositivo": identificador or str(uuid.uuid4()),
        "X-Plataforma": plataforma,
        "X-Version-App": version,
    }


def dispositivo_de(db, identificador):
    return db.query(Dispositivo).filter(Dispositivo.identificador == identificador).one_or_none()


@pytest.fixture
def catalogo(db):
    return crear_producto_con_stock(db, stock=0)


@pytest.fixture
def proveedor(db):
    # NIT aleatorio con puntos y guion: la base de pruebas ya tiene otros proveedores.
    numero = str(uuid.uuid4().int)[:9]
    proveedor = Proveedor(
        nombre=f"Distribuidora B1 {uuid.uuid4().hex[:6]}",
        nit=f"{numero[:3]}.{numero[3:6]}.{numero[6:9]}-7",
        activo=True,
    )
    db.add(proveedor)
    db.commit()
    return proveedor


def datos_compra(proveedor, catalogo, **extra):
    return {
        "id_proveedor": proveedor.id_proveedor,
        "detalles": [{"id_presentacion": catalogo["six"].id_presentacion, "cantidad_solicitada": 2, "precio_pedido": 10000}],
        **extra,
    }


# ============================================================
# DISPOSITIVOS EN EL INICIO DE SESIÓN
# ============================================================

def test_login_registra_y_actualiza_el_dispositivo_sin_duplicarlo(client, db):
    usuario = crear_usuario(db, rol=2)
    identificador = str(uuid.uuid4())
    credenciales = {"username": usuario.usuario, "password": "ClavePrueba123"}

    r = client.post("/login", data=credenciales, headers=cabeceras_dispositivo(identificador, "windows", "26.12.100"))
    assert r.status_code == 200, r.text
    dispositivo = dispositivo_de(db, identificador)
    assert dispositivo.plataforma == "windows"
    assert dispositivo.version_app == "26.12.100"
    assert dispositivo.id_usuario_ultimo == usuario.id_usuario

    otro = crear_usuario(db, rol=2)
    r = client.post(
        "/login",
        data={"username": otro.usuario, "password": "ClavePrueba123"},
        headers=cabeceras_dispositivo(identificador, "windows", "26.12.101"),
    )
    assert r.status_code == 200, r.text
    db.expire_all()
    assert db.query(Dispositivo).filter(Dispositivo.identificador == identificador).count() == 1
    dispositivo = dispositivo_de(db, identificador)
    assert dispositivo.version_app == "26.12.101"
    assert dispositivo.id_usuario_ultimo == otro.id_usuario


@pytest.mark.parametrize("cabeceras", [
    {},
    {"X-Id-Dispositivo": "no-es-un-uuid", "X-Plataforma": "android"},
    {"X-Id-Dispositivo": "", "X-Plataforma": "web"},
])
def test_login_sin_cabecera_valida_funciona_igual(client, db, cabeceras):
    usuario = crear_usuario(db, rol=2)
    antes = db.query(Dispositivo).count()
    r = client.post("/login", data={"username": usuario.usuario, "password": "ClavePrueba123"}, headers=cabeceras)
    assert r.status_code == 200, r.text
    assert r.json()["access_token"]
    assert db.query(Dispositivo).count() == antes


def test_plataforma_desconocida_se_guarda_como_otra(client, db):
    usuario = crear_usuario(db, rol=2)
    identificador = str(uuid.uuid4())
    r = client.post(
        "/login",
        data={"username": usuario.usuario, "password": "ClavePrueba123"},
        headers=cabeceras_dispositivo(identificador, "amiga500", "x" * 50),
    )
    assert r.status_code == 200
    dispositivo = dispositivo_de(db, identificador)
    assert dispositivo.plataforma == "otra"
    assert len(dispositivo.version_app) == 20


def test_login_fallido_no_registra_dispositivo(client, db):
    usuario = crear_usuario(db, rol=2)
    identificador = str(uuid.uuid4())
    r = client.post(
        "/login",
        data={"username": usuario.usuario, "password": "incorrecta"},
        headers=cabeceras_dispositivo(identificador),
    )
    assert r.status_code == 400
    assert dispositivo_de(db, identificador) is None


def test_dispositivos_no_avisa_a_los_clientes():
    assert sincronizacion.DOMINIOS_POR_TABLA["dispositivos"] == ()


# ============================================================
# PROVEEDORES
# ============================================================

def test_proveedor_guarda_dispositivo_y_fecha_del_dispositivo_en_utc(client, db, auth_vendedor):
    identificador = str(uuid.uuid4())
    fecha_local = datetime(2026, 12, 10, 8, 30, tzinfo=timezone(timedelta(hours=-5)))
    r = client.post(
        "/api/proveedores/",
        headers={**auth_vendedor, **cabeceras_dispositivo(identificador)},
        json={
            "nombre": f"Proveedor sin conexión {uuid.uuid4().hex[:6]}",
            "clave_operacion": str(uuid.uuid4()),
            "fecha_registro_dispositivo": fecha_local.isoformat(),
        },
    )
    assert r.status_code == 200, r.text
    proveedor = db.get(Proveedor, r.json()["id_proveedor"])
    assert proveedor.id_dispositivo == dispositivo_de(db, identificador).id_dispositivo
    assert proveedor.fecha_registro_dispositivo == datetime(2026, 12, 10, 13, 30)


def test_proveedor_en_linea_guarda_dispositivo_sin_fecha(client, db, auth_vendedor):
    identificador = str(uuid.uuid4())
    r = client.post(
        "/api/proveedores/",
        headers={**auth_vendedor, **cabeceras_dispositivo(identificador, "web")},
        json={"nombre": f"Proveedor en línea {uuid.uuid4().hex[:6]}"},
    )
    assert r.status_code == 200, r.text
    proveedor = db.get(Proveedor, r.json()["id_proveedor"])
    assert proveedor.id_dispositivo == dispositivo_de(db, identificador).id_dispositivo
    assert proveedor.clave_operacion is None
    assert proveedor.fecha_registro_dispositivo is None


def test_proveedor_reintento_con_la_misma_clave_no_duplica(client, db, auth_vendedor):
    clave = str(uuid.uuid4())
    datos = {"nombre": f"Proveedor reintento {uuid.uuid4().hex[:6]}", "clave_operacion": clave}
    primero = client.post("/api/proveedores/", headers=auth_vendedor, json=datos)
    segundo = client.post("/api/proveedores/", headers=auth_vendedor, json=datos)
    assert primero.status_code == segundo.status_code == 200
    assert primero.json()["id_proveedor"] == segundo.json()["id_proveedor"]
    assert db.query(Proveedor).filter(Proveedor.clave_operacion == clave).count() == 1


@pytest.mark.parametrize("nombre, nit", [
    ("  DISTRIBUIDORA   b1 {sufijo} ", None),   # mismo nombre con otras mayúsculas y espacios
    ("Distribuidóra B1 {sufijo}", None),          # con tilde
    ("Otro nombre {sufijo}", "{nit}"),           # mismo NIT sin puntos ni guion
])
def test_proveedor_duplicado_desde_la_cola_pide_confirmacion(client, db, auth_vendedor, proveedor, nombre, nit):
    sufijo = proveedor.nombre.rsplit(" ", 1)[1]
    nit_limpio = proveedor.nit.replace(".", "").replace("-", "")
    datos = {
        "nombre": nombre.format(sufijo=sufijo),
        "nit": nit.format(nit=nit_limpio) if nit else None,
        "clave_operacion": str(uuid.uuid4()),
    }

    r = client.post("/api/proveedores/", headers=auth_vendedor, json=datos)
    assert r.status_code == 409, r.text
    assert r.headers["X-Error-Code"] == "PROVEEDOR_DUPLICADO"
    assert r.json()["detail"]["proveedor"]["id_proveedor"] == proveedor.id_proveedor

    r = client.post("/api/proveedores/", headers=auth_vendedor, json={**datos, "crear_de_todas_formas": True})
    assert r.status_code == 200, r.text
    assert r.json()["id_proveedor"] != proveedor.id_proveedor


def test_proveedor_inactivo_no_cuenta_como_duplicado(client, db, auth_vendedor, proveedor):
    proveedor.activo = False
    db.commit()
    r = client.post(
        "/api/proveedores/",
        headers=auth_vendedor,
        json={"nombre": proveedor.nombre, "clave_operacion": str(uuid.uuid4())},
    )
    assert r.status_code == 200, r.text


def test_proveedor_en_linea_con_el_mismo_nombre_funciona_como_antes(client, auth_vendedor, proveedor):
    r = client.post("/api/proveedores/", headers=auth_vendedor, json={"nombre": proveedor.nombre})
    assert r.status_code == 200, r.text


def test_la_cola_no_crea_terceros(client, auth_admin):
    r = client.post(
        "/api/proveedores/",
        headers=auth_admin,
        json={"nombre": f"Tercero {uuid.uuid4().hex[:6]}", "id_caja_tercero": 3, "clave_operacion": str(uuid.uuid4())},
    )
    assert r.status_code == 400
    assert "conexión" in r.json()["detail"]


def test_fecha_del_dispositivo_en_el_futuro_se_rechaza(client, auth_vendedor):
    futura = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    r = client.post(
        "/api/proveedores/",
        headers=auth_vendedor,
        json={"nombre": f"Proveedor futuro {uuid.uuid4().hex[:6]}", "clave_operacion": str(uuid.uuid4()),
              "fecha_registro_dispositivo": futura},
    )
    assert r.status_code == 400
    assert "futuro" in r.json()["detail"]


def test_fecha_con_pocos_minutos_de_adelanto_se_acepta(client, auth_vendedor):
    cercana = (datetime.now(timezone.utc) + timedelta(minutes=2)).isoformat()
    r = client.post(
        "/api/proveedores/",
        headers=auth_vendedor,
        json={"nombre": f"Proveedor reloj {uuid.uuid4().hex[:6]}", "clave_operacion": str(uuid.uuid4()),
              "fecha_registro_dispositivo": cercana},
    )
    assert r.status_code == 200, r.text


def test_edicion_de_proveedor_con_valores_viejos_da_conflicto(client, db, auth_vendedor, proveedor):
    identificador = str(uuid.uuid4())
    # Otro dispositivo cambió el teléfono mientras este editaba sin conexión.
    proveedor.telefono = "3001112233"
    db.commit()

    r = client.put(
        f"/api/proveedores/{proveedor.id_proveedor}",
        headers={**auth_vendedor, **cabeceras_dispositivo(identificador)},
        json={"telefono": "3109998877", "valores_anteriores": {"telefono": None}},
    )
    assert r.status_code == 409, r.text
    assert r.headers["X-Error-Code"] == "CONFLICTO_EDICION"
    detalle = r.json()["detail"]
    assert detalle["campos"] == ["telefono"]
    assert detalle["actuales"]["telefono"] == "3001112233"
    db.expire_all()
    assert db.get(Proveedor, proveedor.id_proveedor).telefono == "3001112233"

    r = client.put(
        f"/api/proveedores/{proveedor.id_proveedor}",
        headers={**auth_vendedor, **cabeceras_dispositivo(identificador)},
        json={"telefono": "3109998877", "valores_anteriores": {"telefono": "3001112233", "nombre": proveedor.nombre}},
    )
    assert r.status_code == 200, r.text
    assert r.json()["telefono"] == "3109998877"
    # La operación de la cola anota la actividad del dispositivo.
    assert dispositivo_de(db, identificador) is not None


def test_edicion_de_proveedor_sin_valores_anteriores_funciona_como_antes(client, auth_vendedor, proveedor):
    r = client.put(f"/api/proveedores/{proveedor.id_proveedor}", headers=auth_vendedor, json={"ciudad": "Bogotá"})
    assert r.status_code == 200, r.text
    assert r.json()["ciudad"] == "Bogotá"


def test_valores_anteriores_con_campo_desconocido_se_rechazan(client, auth_vendedor, proveedor):
    r = client.put(
        f"/api/proveedores/{proveedor.id_proveedor}",
        headers=auth_vendedor,
        json={"ciudad": "Cali", "valores_anteriores": {"id_proveedor": 1}},
    )
    assert r.status_code == 400


# ============================================================
# COMPRAS
# ============================================================

def test_compra_desde_la_cola_usa_la_fecha_del_servidor(client, db, auth_vendedor, proveedor, catalogo):
    identificador = str(uuid.uuid4())
    hace_dos_dias = (datetime.now(timezone.utc) - timedelta(days=2)).replace(microsecond=0)
    r = client.post(
        "/api/compras/",
        headers={**auth_vendedor, **cabeceras_dispositivo(identificador)},
        json=datos_compra(proveedor, catalogo, clave_operacion=str(uuid.uuid4()),
                          fecha_registro_dispositivo=hace_dos_dias.isoformat()),
    )
    assert r.status_code == 200, r.text
    compra = db.get(Compra, r.json()["id_compra"])
    assert compra.id_dispositivo == dispositivo_de(db, identificador).id_dispositivo
    assert compra.fecha_registro_dispositivo == hace_dos_dias.replace(tzinfo=None)
    # D3: la fecha del pedido es la del servidor, no la del dispositivo.
    assert abs((compra.fecha_pedido - datetime.now(timezone.utc).replace(tzinfo=None)).total_seconds()) < 120


def test_compra_reintento_con_la_misma_clave_no_duplica(client, db, auth_vendedor, proveedor, catalogo):
    clave = str(uuid.uuid4())
    datos = datos_compra(proveedor, catalogo, clave_operacion=clave)
    primero = client.post("/api/compras/", headers=auth_vendedor, json=datos)
    segundo = client.post("/api/compras/", headers=auth_vendedor, json=datos)
    assert primero.status_code == segundo.status_code == 200, segundo.text
    assert primero.json()["id_compra"] == segundo.json()["id_compra"]
    assert segundo.json()["total"] == primero.json()["total"]
    assert db.query(Compra).filter(Compra.clave_operacion == clave).count() == 1


def test_compra_con_presentacion_desactivada_se_rechaza_con_su_mensaje(client, db, auth_vendedor, proveedor, catalogo):
    catalogo["six"].activo = False
    db.commit()
    r = client.post("/api/compras/", headers=auth_vendedor,
                    json=datos_compra(proveedor, catalogo, clave_operacion=str(uuid.uuid4())))
    assert r.status_code == 404
    assert "inactiva" in r.json()["detail"]


def test_edicion_de_compra_con_valores_viejos_da_conflicto(client, db, auth_vendedor, proveedor, catalogo):
    compra = client.post("/api/compras/", headers=auth_vendedor, json=datos_compra(proveedor, catalogo)).json()
    id_compra = compra["id_compra"]
    # Otro dispositivo puso la factura.
    r = client.put(f"/api/compras/{id_compra}", headers=auth_vendedor, json={"numero_factura": "F-100"})
    assert r.status_code == 200

    r = client.put(
        f"/api/compras/{id_compra}",
        headers=auth_vendedor,
        json={"numero_factura": "F-200", "valores_anteriores": {"numero_factura": None}},
    )
    assert r.status_code == 409, r.text
    assert r.json()["detail"]["actuales"]["numero_factura"] == "F-100"

    r = client.put(
        f"/api/compras/{id_compra}",
        headers=auth_vendedor,
        json={
            "numero_factura": "F-200",
            "valores_anteriores": {
                "numero_factura": "F-100",
                "fecha_entrega": compra["fecha_entrega"],
                "estado_pedido": "pendiente",
                "id_proveedor": proveedor.id_proveedor,
            },
        },
    )
    assert r.status_code == 200, r.text
    assert r.json()["numero_factura"] == "F-200"


def test_conflicto_compara_fechas_sin_depender_del_formato(client, db, auth_vendedor, proveedor, catalogo):
    compra = client.post(
        "/api/compras/", headers=auth_vendedor,
        json=datos_compra(proveedor, catalogo, fecha_entrega="2026-12-20T00:00:00"),
    ).json()
    r = client.put(
        f"/api/compras/{compra['id_compra']}",
        headers=auth_vendedor,
        json={"observaciones": "Entregar en la mañana",
              "valores_anteriores": {"fecha_entrega": "2026-12-20T00:00:00Z"}},
    )
    assert r.status_code == 200, r.text


def test_compra_recibida_no_se_edita_desde_la_cola(client, db, auth_vendedor, proveedor, catalogo):
    compra = client.post("/api/compras/", headers=auth_vendedor, json=datos_compra(proveedor, catalogo)).json()
    registro = db.get(Compra, compra["id_compra"])
    registro.fecha_recepcion = datetime.now(timezone.utc).replace(tzinfo=None)
    db.commit()
    r = client.put(
        f"/api/compras/{compra['id_compra']}",
        headers=auth_vendedor,
        json={"estado_pedido": "cancelada", "valores_anteriores": {"estado_pedido": "pendiente"}},
    )
    assert r.status_code == 400
    assert "recibida" in r.json()["detail"]
