"""
Configuración común de pruebas.

Reglas (ver .claude/reglas/REGLAS.md §2 y §15):
    - Solo se ejecutan contra la base de pruebas autorizada. Antes de
      cualquier prueba se verifica el servidor y la base; si no
      coinciden, la ejecución se detiene.
    - Cada prueba trabaja dentro de una transacción que SIEMPRE se
      revierte al terminar. Aunque el código probado haga commit(),
      solo libera un SAVEPOINT interno; nada queda guardado.

Ejecutar desde Backend/ con el entorno virtual:
    venv\\Scripts\\python.exe -m pytest
"""
import os
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.security import create_access_token, get_password_hash
from app.database import engine, get_db
from app.main import app
from app.models.usuarios import Usuario


# Servidor y base autorizados para pruebas. Si el contenedor se
# recrea, su hostname cambia: actualizar con SELECT @@hostname; o
# definir la variable de entorno PRUEBAS_HOSTNAME_AUTORIZADO.
HOSTNAME_AUTORIZADO = os.getenv("PRUEBAS_HOSTNAME_AUTORIZADO", "4fc7f0689562")
BASE_AUTORIZADA = "cigarreria_jj"

# Hash calculado una sola vez (bcrypt es lento a propósito).
_HASH_PRUEBA = None


# ============================================================
# GUARDA DE SEGURIDAD
# ============================================================

@pytest.fixture(scope="session", autouse=True)
def verificar_base_autorizada():
    with engine.connect() as conexion:
        hostname, base = conexion.exec_driver_sql(
            "SELECT @@hostname, DATABASE()"
        ).fetchone()

    if hostname != HOSTNAME_AUTORIZADO or (base or "").lower() != BASE_AUTORIZADA:
        pytest.exit(
            f"Base no autorizada para pruebas: servidor={hostname}, base={base}. "
            f"Se esperaba servidor={HOSTNAME_AUTORIZADO}, base={BASE_AUTORIZADA}.",
            returncode=2,
        )


# ============================================================
# REDIS AISLADO PARA BOLSILLOS
# ============================================================

@pytest.fixture(autouse=True)
def redis_bolsillos_aislado(monkeypatch):
    """
    Los incrementos de Redis no se revierten con la transacción de
    MySQL: cada prueba usa claves temporales propias para el disponible
    de bolsillos y las elimina al terminar. Así la caché real no cambia.
    """
    from app.core.redis import redis_pos
    from app.services import bolsillos_service

    sufijo = uuid.uuid4().hex[:12]
    clave_total = f"pytest:bolsillos:total:{sufijo}"
    prefijo_marcas = f"pytest:bolsillos:aplicado:{sufijo}:"

    monkeypatch.setattr(bolsillos_service, "REDIS_KEY_TOTAL", clave_total)
    monkeypatch.setattr(bolsillos_service, "REDIS_PREFIJO_APLICADO", prefijo_marcas)

    try:
        yield clave_total
    finally:
        redis_pos.delete(clave_total)
        for clave in redis_pos.scan_iter(match=f"{prefijo_marcas}*"):
            redis_pos.delete(clave)


@pytest.fixture(autouse=True)
def redis_sincronizacion_aislado(monkeypatch):
    """
    Avisos de sincronización (PLAN_OFFLINE.md, fase A1): cada prueba usa
    claves y canal propios, para no cambiar las versiones reales ni avisar
    a los dispositivos conectados. Devuelve el prefijo usado.
    """
    from app.core import sincronizacion
    from app.core.redis import redis_pos

    prefijo = f"pytest:sync:{uuid.uuid4().hex[:12]}:"
    monkeypatch.setattr(sincronizacion, "PREFIJO_VERSION", prefijo + "version:")
    monkeypatch.setattr(sincronizacion, "CLAVE_EPOCA", prefijo + "epoca")
    monkeypatch.setattr(sincronizacion, "CANAL", prefijo + "cambios")

    try:
        yield prefijo
    finally:
        for clave in redis_pos.scan_iter(match=f"{prefijo}*"):
            redis_pos.delete(clave)


# ============================================================
# SESIÓN AISLADA
# ============================================================

@pytest.fixture
def db():
    """
    Sesión dentro de una transacción externa que se revierte siempre.
    commit() y rollback() del código probado actúan sobre un SAVEPOINT
    que se reinicia automáticamente.
    """
    conexion = engine.connect()
    transaccion_externa = conexion.begin()

    sesion = Session(bind=conexion, autoflush=False, autocommit=False)
    sesion.begin_nested()

    @event.listens_for(sesion, "after_transaction_end")
    def reiniciar_savepoint(sesion_actual, transaccion):
        if transaccion.nested and not transaccion.parent.nested:
            sesion_actual.begin_nested()

    try:
        yield sesion
    finally:
        event.remove(sesion, "after_transaction_end", reiniciar_savepoint)
        sesion.close()
        transaccion_externa.rollback()
        conexion.close()


@pytest.fixture
def client(db):
    """Cliente HTTP que usa la sesión aislada en todos los endpoints."""

    def _get_db_prueba():
        yield db

    app.dependency_overrides[get_db] = _get_db_prueba

    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_db, None)


# ============================================================
# USUARIOS Y AUTENTICACIÓN
# ============================================================

def _hash_prueba() -> str:
    global _HASH_PRUEBA
    if _HASH_PRUEBA is None:
        _HASH_PRUEBA = get_password_hash("ClavePrueba123")
    return _HASH_PRUEBA


def crear_usuario(db: Session, rol: int, **datos) -> Usuario:
    """Crea un usuario de prueba (dentro de la transacción aislada)."""
    sufijo = uuid.uuid4().hex[:10]
    usuario = Usuario(
        nombre=datos.pop("nombre", f"Prueba rol {rol}"),
        usuario=datos.pop("usuario", f"pytest_{sufijo}"),
        contrasena=_hash_prueba(),
        rol=rol,
        activo=datos.pop("activo", True),
        debe_cambiar_contrasena=datos.pop("debe_cambiar_contrasena", False),
        **datos,
    )
    db.add(usuario)
    # commit() libera el SAVEPOINT de la prueba: si luego un endpoint hace
    # rollback por un error, el usuario de prueba no se pierde. Todo se
    # revierte igualmente al terminar la prueba.
    db.commit()
    return usuario


def encabezados_de(usuario: Usuario) -> dict:
    token = create_access_token({"id": usuario.id_usuario, "rol": usuario.rol})
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def admin(db) -> Usuario:
    return crear_usuario(db, rol=1, nombre="Admin prueba")


@pytest.fixture
def vendedor(db) -> Usuario:
    return crear_usuario(db, rol=2, nombre="Vendedor prueba")


@pytest.fixture
def cliente_deudor(db) -> Usuario:
    return crear_usuario(db, rol=3, nombre="Cliente prueba")


@pytest.fixture
def auth_admin(admin) -> dict:
    return encabezados_de(admin)


@pytest.fixture
def auth_vendedor(vendedor) -> dict:
    return encabezados_de(vendedor)
