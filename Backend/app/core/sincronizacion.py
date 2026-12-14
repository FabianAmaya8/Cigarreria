"""
Sincronización entre dispositivos (PLAN_OFFLINE.md, fase A1).

Detecta qué datos cambian en cada transacción confirmada y lo avisa a los
dispositivos conectados, sin enviar datos: solo el nombre del dominio
(«inventario», «ventas»…) y su nueva versión. Cada dispositivo vuelve a pedir
los datos por los endpoints de siempre, con sus permisos de siempre.

Funcionamiento:
    - after_flush / do_orm_execute: anotan en la sesión las tablas tocadas.
    - after_commit: traduce las tablas a dominios, incrementa en Redis
      `sync:version:<dominio>` y publica el cambio en el canal `sync:cambios`.
    - after_rollback: descarta lo anotado (una transacción revertida no avisa).

La «época» (`sync:epoca`) identifica la vida actual de los contadores: si
Redis se vacía o se reinicia, cambia y los clientes vuelven a pedir todo una
vez. MySQL sigue siendo la fuente de verdad; esto es solo un aviso.

Si Redis no está disponible, los commits no fallan: el aviso se pierde y se
registra en el log (los clientes se ponen al día al reconectar).
"""
import itertools
import json
import logging
import uuid

from sqlalchemy import event

from app.core.redis import redis_pos

logger = logging.getLogger("cigarreria.sincronizacion")

# Claves de Redis (variables de módulo para que las pruebas usen claves propias).
PREFIJO_VERSION = "sync:version:"
CLAVE_EPOCA = "sync:epoca"
CANAL = "sync:cambios"

# Clave en session.info donde se acumulan las tablas de la transacción.
_CLAVE_TABLAS = "sincronizacion_tablas"

# Dominio de respaldo para tablas sin correspondencia: el cliente refresca todo.
DOMINIO_GENERAL = "general"

# Las mesas del POS viven solo en Redis: las avisa routers/pos.py.
DOMINIO_POS = "pos"

# Tabla → dominios que cambian. Los dominios son áreas de datos; el frontend
# decide qué consultas refrescar por cada uno.
DOMINIOS_POR_TABLA = {
    "almacenes": ("almacenes", "inventario"),
    "arqueos_caja": ("finanzas",),
    "bolsillos": ("bolsillos",),
    "bolsillo_movimientos": ("bolsillos",),
    "cajas": ("finanzas",),
    "categorias": ("productos",),
    "cierres_dia": ("finanzas",),
    "cierre_metodos_pago": ("finanzas",),
    "compensaciones": ("compras", "bolsillos", "finanzas"),
    "compras": ("compras", "proveedores"),
    "conceptos_cobro": ("ventas", "deudas"),
    "detalle_compra": ("compras", "proveedores"),
    "detalle_deuda": ("deudas",),
    "detalle_devolucion_compra": ("compras",),
    "detalle_venta": ("ventas",),
    "deudas": ("deudas",),
    # Registro de instalaciones (login y operaciones sin conexión): no se avisa a los
    # clientes; ninguna pantalla lo muestra todavía.
    "dispositivos": (),
    "devoluciones_compra": ("compras",),
    "gastos": ("finanzas",),
    "inventario": ("inventario",),
    "inventario_presentaciones": ("inventario",),
    "libro_mayor": ("finanzas",),
    # El registro de actividad no se muestra en ninguna pantalla sincronizada.
    "logs": (),
    "marcas": ("productos",),
    "metodos_pago": ("metodos_pago",),
    "movimientos_inventario": ("inventario",),
    "pago_origen": ("compras", "finanzas"),
    "pagos_compra": ("compras", "finanzas"),
    "pagos_venta": ("ventas", "deudas", "finanzas"),
    "presentaciones_producto": ("productos",),
    "productos": ("productos",),
    "proveedores": ("proveedores",),
    "proveedores_productos": ("proveedores",),
    "roles": ("usuarios",),
    "usuarios": ("usuarios",),
    "ventas": ("ventas",),
}

# Todos los dominios que existen (para /versiones).
DOMINIOS = sorted(
    {dominio for dominios in DOMINIOS_POR_TABLA.values() for dominio in dominios}
    | {DOMINIO_POS, DOMINIO_GENERAL}
)

# Dominios que recibe el cliente (rol 3): solo lo que puede consultar.
DOMINIOS_CLIENTE = frozenset({"productos", "inventario", "deudas", DOMINIO_GENERAL})

ROL_CLIENTE = 3


def dominios_visibles(rol: int) -> frozenset:
    """Dominios que puede recibir un usuario según su rol (leído de la base)."""
    if rol == ROL_CLIENTE:
        return DOMINIOS_CLIENTE
    return frozenset(DOMINIOS)


def dominios_de_tablas(tablas) -> set:
    """Traduce nombres de tablas a dominios. Una tabla desconocida → «general»."""
    dominios = set()
    for tabla in tablas:
        correspondencia = DOMINIOS_POR_TABLA.get(tabla)
        if correspondencia is None:
            logger.warning("Tabla sin dominio de sincronización: %s", tabla)
            dominios.add(DOMINIO_GENERAL)
        else:
            dominios.update(correspondencia)
    return dominios


# ============================================================
# REDIS: ÉPOCA, VERSIONES Y PUBLICACIÓN
# ============================================================

def asegurar_epoca() -> str:
    """Devuelve la época actual; la crea si no existe (Redis nuevo o vaciado)."""
    redis_pos.set(CLAVE_EPOCA, uuid.uuid4().hex, nx=True)
    return redis_pos.get(CLAVE_EPOCA)


def obtener_estado(permitidos=None) -> dict:
    """
    Época y versión de cada dominio (0 si nunca cambió desde la época actual).
    Lanza la excepción de Redis si no está disponible.
    """
    dominios = [d for d in DOMINIOS if permitidos is None or d in permitidos]
    epoca = asegurar_epoca()
    valores = redis_pos.mget([PREFIJO_VERSION + d for d in dominios]) if dominios else []
    return {
        "epoca": epoca,
        "versiones": {d: int(v or 0) for d, v in zip(dominios, valores)},
    }


def filtrar_cambio(cambio: dict, permitidos) -> dict:
    """Deja en un aviso solo los dominios que el usuario puede recibir."""
    return {
        "epoca": cambio.get("epoca"),
        "versiones": {
            d: v for d, v in (cambio.get("versiones") or {}).items() if d in permitidos
        },
    }


def notificar_dominios(dominios) -> None:
    """
    Incrementa la versión de los dominios y publica el aviso. Nunca lanza
    excepciones: si Redis falla, el cambio ya está guardado en MySQL y los
    clientes se pondrán al día al reconectar.
    """
    dominios = sorted(set(dominios))
    if not dominios:
        return
    try:
        epoca = asegurar_epoca()
        tuberia = redis_pos.pipeline(transaction=True)
        for dominio in dominios:
            tuberia.incr(PREFIJO_VERSION + dominio)
        versiones = tuberia.execute()
        redis_pos.publish(
            CANAL,
            json.dumps({"epoca": epoca, "versiones": dict(zip(dominios, versiones))}),
        )
    except Exception as error:  # noqa: BLE001 — el aviso nunca debe romper la operación
        logger.warning("No se pudo avisar el cambio de %s: %s", dominios, error)


# ============================================================
# EVENTOS DE LA SESIÓN DE SQLALCHEMY
# ============================================================

def _anotar(sesion, tablas) -> None:
    if tablas:
        sesion.info.setdefault(_CLAVE_TABLAS, set()).update(tablas)


def _despues_de_flush(sesion, contexto_flush) -> None:
    # En after_flush las listas new/dirty/deleted aún muestran lo enviado.
    tablas = set()
    for objeto in itertools.chain(sesion.new, sesion.deleted):
        tabla = getattr(type(objeto), "__tablename__", None)
        if tabla:
            tablas.add(tabla)
    for objeto in sesion.dirty:
        tabla = getattr(type(objeto), "__tablename__", None)
        if tabla and sesion.is_modified(objeto, include_collections=False):
            tablas.add(tabla)
    _anotar(sesion, tablas)


def _al_ejecutar(estado) -> None:
    # Actualizaciones y borrados masivos (query.update / query.delete) no
    # pasan por el flush: se anotan aquí.
    es_escritura = (
        getattr(estado, "is_update", False)
        or getattr(estado, "is_delete", False)
        or getattr(estado, "is_insert", False)
    )
    if not es_escritura:
        return
    mapper = getattr(estado, "bind_mapper", None)
    tabla = getattr(getattr(mapper, "local_table", None), "name", None)
    # Sin tabla identificable: se anota una desconocida, que avisa «general».
    _anotar(estado.session, {tabla or "__desconocida__"})


def _despues_de_commit(sesion) -> None:
    tablas = sesion.info.pop(_CLAVE_TABLAS, None)
    if tablas:
        notificar_dominios(dominios_de_tablas(tablas))


def _despues_de_rollback(sesion) -> None:
    sesion.info.pop(_CLAVE_TABLAS, None)


def registrar_eventos(objetivo) -> None:
    """Activa la detección de cambios en una fábrica de sesiones (o una sesión)."""
    event.listen(objetivo, "after_flush", _despues_de_flush)
    event.listen(objetivo, "do_orm_execute", _al_ejecutar)
    event.listen(objetivo, "after_commit", _despues_de_commit)
    event.listen(objetivo, "after_rollback", _despues_de_rollback)
