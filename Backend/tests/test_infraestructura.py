"""
Fase 3: pruebas de la infraestructura de pruebas, la base y el tiempo.
"""
from datetime import date, datetime
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError

from app.core.tiempo import (
    ahora_utc,
    fecha_negocio,
    rango_utc_de_dias_negocio,
)
from app.database import engine
from app.models.cajas import Caja
from app.models.deudas import Deuda
from app.models.pagos_venta import PagoVenta
from app.models.usuarios import Usuario
from tests.conftest import HOSTNAME_AUTORIZADO, crear_usuario


# ============================================================
# CONEXIÓN Y AISLAMIENTO
# ============================================================

def test_conexion_a_base_autorizada(db):
    hostname, base, zona = db.execute(
        text("SELECT @@hostname, DATABASE(), @@session.time_zone")
    ).fetchone()

    assert hostname == HOSTNAME_AUTORIZADO
    assert base.lower() == "cigarreria_jj"
    assert zona == "+00:00"


def test_commit_del_codigo_no_persiste(db):
    usuario = crear_usuario(db, rol=3, usuario="pytest_aislamiento")
    db.commit()

    # Dentro de la prueba el registro existe...
    assert db.query(Usuario).filter_by(usuario="pytest_aislamiento").count() == 1

    # ...pero otra conexión no lo ve: la transacción externa nunca se
    # confirma y se revierte al terminar la prueba.
    with engine.connect() as otra_conexion:
        visibles = otra_conexion.exec_driver_sql(
            "SELECT COUNT(*) FROM usuarios WHERE usuario = 'pytest_aislamiento'"
        ).scalar()

    assert usuario.id_usuario is not None
    assert visibles == 0


def test_no_quedan_datos_de_pruebas_anteriores():
    with engine.connect() as conexion:
        restantes = conexion.execute(
            text("SELECT COUNT(*) FROM usuarios WHERE usuario LIKE :patron"),
            {"patron": "pytest\\_%"},
        ).scalar()

    assert restantes == 0


def test_sesion_utilizable_tras_error_de_restriccion(db, admin):
    # Pago sin venta ni deuda: viola chk_pagos_venta_origen.
    with pytest.raises((IntegrityError, OperationalError)):
        with db.begin_nested():
            db.add(PagoVenta(id_metodo=1, monto=Decimal("100"), id_usuario=admin.id_usuario))
            db.flush()

    # La sesión sigue funcionando después del error.
    assert db.query(Usuario).filter_by(id_usuario=admin.id_usuario).count() == 1


# ============================================================
# RESTRICCIONES CLAVE DE LA ESTRUCTURA
# ============================================================

def test_datos_basicos_de_cajas(db):
    cajas = {c.id_caja: c for c in db.query(Caja).all()}

    assert cajas[1].permite_negativo is True
    assert cajas[2].permite_negativo is False
    assert cajas[3].permite_negativo is False


def test_principal_puede_quedar_negativa_y_recargas_no(db):
    principal = db.get(Caja, 1)
    principal.saldo_actual = Decimal("-15000")
    db.flush()
    assert db.get(Caja, 1).saldo_actual == Decimal("-15000")

    with pytest.raises((IntegrityError, OperationalError)):
        with db.begin_nested():
            recargas = db.get(Caja, 3)
            recargas.saldo_actual = Decimal("-1")
            db.flush()


def test_deuda_estado_incoherente_es_rechazado(db, cliente_deudor):
    with pytest.raises((IntegrityError, OperationalError)):
        with db.begin_nested():
            db.add(
                Deuda(
                    id_usuario=cliente_deudor.id_usuario,
                    total=Decimal("38000"),
                    saldo=Decimal("20000"),
                    estado="pendiente",
                )
            )
            db.flush()


# ============================================================
# TIEMPO
# ============================================================

def test_ahora_utc_sin_zona():
    assert ahora_utc().tzinfo is None


def test_cierre_nocturno_no_pasa_al_dia_siguiente():
    # 2026-11-29 02:00 UTC = 2026-11-28 21:00 en Bogotá.
    assert fecha_negocio(datetime(2026, 11, 29, 2, 0)) == date(2026, 11, 28)


def test_rango_utc_de_un_dia_comercial():
    inicio, fin = rango_utc_de_dias_negocio(date(2026, 11, 28), date(2026, 11, 28))

    assert inicio == datetime(2026, 11, 28, 5, 0)
    assert fin == datetime(2026, 11, 29, 5, 0)


# ============================================================
# CLIENTE HTTP Y AUTENTICACIÓN
# ============================================================

def test_endpoint_protegido_sin_token(client):
    respuesta = client.get("/api/usuarios/")
    assert respuesta.status_code == 401


def test_endpoint_protegido_con_admin_de_prueba(client, admin, auth_admin):
    respuesta = client.get("/api/usuarios/", headers=auth_admin)

    assert respuesta.status_code == 200
    ids = [u["id_usuario"] for u in respuesta.json()]
    assert admin.id_usuario in ids
