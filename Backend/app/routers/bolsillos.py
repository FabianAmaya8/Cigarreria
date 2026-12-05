"""
Bolsillos, disponible y cierres por turno (REGLAS.md §11 y §12).

    - Los movimientos de dinero pasan por services/bolsillos_service.py
      y services/cierres_service.py, que registran todo en libro_mayor.
    - Redis se actualiza solo después del commit y se puede reconstruir
      desde MySQL.
    - Fechas: días comerciales en America/Bogota (core/tiempo.py).
"""
import json
import re
from decimal import Decimal, InvalidOperation
from datetime import date, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.permissions import require_admin, require_staff
from app.core.tiempo import hoy_negocio, rango_utc_de_dias_negocio
from app.database import get_db
from app.models.bolsillo import Bolsillo
from app.models.bolsilloMovimiento import BolsilloMovimiento
from app.models.cajas import Caja
from app.models.cierre_dia import CierreDia
from app.models.categorias import Categoria
from app.models.conceptos_cobro import ConceptoCobro
from app.models.detalle_venta import DetalleVenta
from app.models.marcas import Marca
from app.models.metodos_pago import MetodoPago
from app.models.presentaciones_producto import PresentacionProducto
from app.models.productos import Producto
from app.models.usuarios import Usuario
from app.models.ventas import Venta
from app.schemas.bolsillos import (
    BolsilloCreate,
    BolsilloResponse,
    BolsilloUpdate,
    MovimientoBolsilloCreate,
    MovimientoBolsilloResponse,
    PagoBolsilloCreate,
    CierreTurnoCreate,
    CierreTurnoResponse,
    CierreDiaRangoResponse,
    TurnoActualResponse,
)
from app.services import bolsillos_service, cierres_service
from app.services.dinero_service import CAJA_CHANCE, CAJA_PRINCIPAL, CAJA_RECARGAS
from app.utils.registrar_logs import registrar_log


BOLSILLO_META_PREFIX = "__bolsillo_meta__:"

CENTAVOS = Decimal("0.01")

router = APIRouter(
    prefix="/api/bolsillos",
    tags=["Cierre de Dia / Bolsillos"],
)


# ============================================================
# UTILIDADES
# ============================================================

def _decimal(valor) -> Decimal:
    try:
        return Decimal(str(valor or 0)).quantize(CENTAVOS)
    except (InvalidOperation, TypeError, ValueError):
        return Decimal("0.00")


def _validar_rango(desde: date, hasta: date) -> None:
    if desde > hasta:
        raise HTTPException(
            status_code=400,
            detail="La fecha inicial no puede ser posterior a la fecha final",
        )


# ============================================================
# METADATOS Y SERIALIZACIÓN
# ============================================================

def _extraer_meta(descripcion: Optional[str]):
    if not descripcion:
        return {
            "descripcion": None,
            "color": None,
            "icono": None,
        }

    if descripcion.startswith(BOLSILLO_META_PREFIX):
        payload = descripcion[len(BOLSILLO_META_PREFIX):]

        try:
            data = json.loads(payload)
        except json.JSONDecodeError:
            data = {}

        return {
            "descripcion": data.get("descripcion") or None,
            "color": data.get("color") or None,
            "icono": data.get("icono") or None,
        }

    return {
        "descripcion": descripcion,
        "color": None,
        "icono": None,
    }


def _codificar_meta(
    descripcion=None,
    color=None,
    icono=None,
):
    payload = {
        "descripcion": descripcion or None,
        "color": color or None,
        "icono": icono or None,
    }

    if any(valor not in (None, "") for valor in payload.values()):
        return BOLSILLO_META_PREFIX + json.dumps(
            payload,
            ensure_ascii=False,
        )

    return None


def _serializar_bolsillo(bolsillo):
    meta = _extraer_meta(bolsillo.descripcion)

    return {
        "id_bolsillo": bolsillo.id_bolsillo,
        "nombre": bolsillo.nombre,
        "descripcion": meta["descripcion"],
        "color": meta["color"],
        "icono": meta["icono"],
        "saldo_actual": bolsillo.saldo_actual,
        "activo": bolsillo.activo,
        "fecha_creacion": bolsillo.fecha_creacion,
    }


def _serializar_movimiento(movimiento, nombre_bolsillo: str, nombre_usuario: str):
    return {
        "id_movimiento": movimiento.id_movimiento,
        "id_bolsillo": movimiento.id_bolsillo,
        "nombre_bolsillo": nombre_bolsillo,
        "id_usuario": movimiento.id_usuario,
        "nombre_usuario": nombre_usuario,
        "tipo": movimiento.tipo,
        "monto": movimiento.monto,
        "motivo": movimiento.motivo,
        "fecha": movimiento.fecha,
    }


def _serializar_cierre(db: Session, cierre: CierreDia) -> dict:
    nombres_cajas = {c.id_caja: c.nombre for c in db.query(Caja).all()}
    nombres_metodos = {m.id_metodo: m.nombre for m in db.query(MetodoPago).all()}

    return {
        "id_cierre": cierre.id_cierre,
        "turno": cierre.turno,
        "fecha": cierre.fecha,
        "periodo_desde": cierre.periodo_desde,
        "periodo_hasta": cierre.periodo_hasta,
        "id_cierre_anterior": cierre.id_cierre_anterior,
        "total_ventas": cierre.total_ventas,
        "total_abonos": cierre.total_abonos,
        "total_gastos": cierre.total_gastos,
        "cantidad_a_dejar": cierre.cantidad_a_dejar,
        "total_enviado_bolsillos": cierre.total_enviado_bolsillos,
        "efectivo": {
            "efectivo_inicial": cierre.efectivo_inicial,
            "entradas": cierre.entradas_efectivo,
            "salidas": cierre.salidas_efectivo,
            "estimado": cierre.efectivo_estimado,
            "contado_total": cierre.efectivo_contado_total,
            "diferencia": cierre.diferencia_efectivo,
        },
        "cajas": [
            {
                "id_caja": arqueo.id_caja,
                "caja": nombres_cajas.get(arqueo.id_caja, str(arqueo.id_caja)),
                "saldo_apertura": arqueo.saldo_apertura,
                "entradas": arqueo.entradas,
                "salidas": arqueo.salidas,
                "saldo_teorico": arqueo.saldo_cierre,
                "enviado_bolsillos": arqueo.enviado_bolsillos,
                "saldo_final": arqueo.saldo_final,
                "efectivo_contado": arqueo.efectivo_contado,
            }
            for arqueo in sorted(cierre.arqueos, key=lambda a: a.id_caja)
        ],
        "metodos_pago": [
            {
                "id_metodo_pago": detalle.id_metodo_pago,
                "nombre": nombres_metodos.get(detalle.id_metodo_pago, ""),
                "total_recibido": detalle.total_recibido,
                "total_vueltas": detalle.total_vueltas,
                "total": detalle.total,
            }
            for detalle in sorted(cierre.metodos_pago, key=lambda d: d.id_metodo_pago)
        ],
        "id_usuario": cierre.id_usuario,
        "usuario_nombre": cierre.usuario.nombre if cierre.usuario else None,
        "observaciones": cierre.observaciones,
        "fecha_cierre": cierre.fecha_cierre,
    }


# ============================================================
# CREAR BOLSILLO
# ============================================================

@router.post(
    "/",
    response_model=BolsilloResponse,
)
def crear_bolsillo(
    data: BolsilloCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    """
    Crea un bolsillo. Si se indica saldo inicial, se asigna desde el
    disponible (exige disponible suficiente).
    """
    monto_inicial = _decimal(data.saldo_actual)

    if monto_inicial < 0:
        raise HTTPException(
            status_code=400,
            detail="Monto inválido",
        )

    cambios_redis = []

    try:
        bolsillo = Bolsillo(
            nombre=data.nombre,
            descripcion=_codificar_meta(
                data.descripcion,
                data.color,
                data.icono,
            ),
            saldo_actual=Decimal("0.00"),
        )

        db.add(bolsillo)
        db.flush()

        if monto_inicial > 0:
            resultado = bolsillos_service.mover_bolsillo(
                db,
                tipo="entrada",
                id_bolsillo=bolsillo.id_bolsillo,
                monto=monto_inicial,
                id_usuario=user.id_usuario,
                motivo="Saldo inicial del bolsillo",
            )
            cambios_redis = resultado.cambios_redis

        registrar_log(
            db,
            user.id_usuario,
            "Crear bolsillo",
            f"Bolsillo creado: {data.nombre}. Saldo inicial: ${monto_inicial}",
            tabla="bolsillos",
            commit=False,
        )

        db.commit()
        db.refresh(bolsillo)

    except Exception:
        db.rollback()
        raise

    bolsillos_service.aplicar_cambios_redis(cambios_redis)

    return _serializar_bolsillo(bolsillo)


# ============================================================
# LISTAR BOLSILLOS
# ============================================================

@router.get(
    "/",
    response_model=List[BolsilloResponse],
)
def listar_bolsillos(
    db: Session = Depends(get_db),
):
    bolsillos = (
        db.query(Bolsillo)
        .filter(Bolsillo.activo.is_(True))
        .order_by(Bolsillo.id_bolsillo.asc())
        .all()
    )

    return [
        _serializar_bolsillo(bolsillo)
        for bolsillo in bolsillos
    ]


# ============================================================
# TOTAL DISPONIBLE
# Estas rutas deben estar antes de /{id_bolsillo}
# ============================================================

@router.get("/total-disponible")
def total_disponible_bolsillos(
    db: Session = Depends(get_db),
):
    return {
        "total": bolsillos_service.obtener_disponible(db),
    }


@router.post("/total-disponible/reconstruir")
def reconstruir_total_disponible(
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_admin),
):
    """Recalcula el disponible desde MySQL y actualiza Redis (solo administrador)."""
    anterior = bolsillos_service.disponible_redis()
    total = bolsillos_service.reconstruir_redis(db)

    registrar_log(
        db,
        user.id_usuario,
        "Reconstruir disponible",
        f"Disponible de bolsillos reconstruido desde MySQL: ${total} (Redis tenía {anterior})",
        tabla="libro_mayor",
        commit=True,
    )

    return {
        "total": total,
        "anterior_redis": anterior,
    }


# ============================================================
# MOVIMIENTOS HISTÓRICOS
# ============================================================

@router.get(
    "/movimientos",
    response_model=List[MovimientoBolsilloResponse],
)
def listar_movimientos(
    desde: date | None = None,
    hasta: date | None = None,
    db: Session = Depends(get_db),
):
    hoy = hoy_negocio()

    if desde is None:
        desde = hoy - timedelta(days=1)

    if hasta is None:
        hasta = hoy

    _validar_rango(desde, hasta)

    inicio, fin = rango_utc_de_dias_negocio(desde, hasta)

    movimientos = (
        db.query(
            BolsilloMovimiento.id_movimiento,
            BolsilloMovimiento.id_bolsillo,
            Bolsillo.nombre.label("nombre_bolsillo"),
            BolsilloMovimiento.id_usuario,
            Usuario.nombre.label("nombre_usuario"),
            BolsilloMovimiento.tipo,
            BolsilloMovimiento.monto,
            BolsilloMovimiento.motivo,
            BolsilloMovimiento.fecha,
        )
        .join(
            Bolsillo,
            Bolsillo.id_bolsillo == BolsilloMovimiento.id_bolsillo,
        )
        .join(
            Usuario,
            Usuario.id_usuario == BolsilloMovimiento.id_usuario,
        )
        .filter(
            BolsilloMovimiento.fecha >= inicio,
            BolsilloMovimiento.fecha < fin,
        )
        .order_by(
            BolsilloMovimiento.fecha.desc(),
        )
        .all()
    )

    return [
        {
            "id_movimiento": movimiento.id_movimiento,
            "id_bolsillo": movimiento.id_bolsillo,
            "nombre_bolsillo": movimiento.nombre_bolsillo,
            "id_usuario": movimiento.id_usuario,
            "nombre_usuario": movimiento.nombre_usuario,
            "tipo": movimiento.tipo,
            "monto": movimiento.monto,
            "motivo": movimiento.motivo,
            "fecha": movimiento.fecha,
        }
        for movimiento in movimientos
    ]


# ============================================================
# MOVER DINERO ENTRE DISPONIBLE Y BOLSILLO
# ============================================================

@router.post(
    "/movimiento",
    response_model=MovimientoBolsilloResponse,
)
def mover_dinero_bolsillo(
    data: MovimientoBolsilloCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    """
    entrada: del disponible al bolsillo. salida: del bolsillo al
    disponible. (id_caja se acepta por compatibilidad y no se usa.)
    """
    try:
        resultado = bolsillos_service.mover_bolsillo(
            db,
            tipo=data.tipo,
            id_bolsillo=data.id_bolsillo,
            monto=data.monto,
            id_usuario=user.id_usuario,
            motivo=data.motivo,
        )

        bolsillo = db.get(Bolsillo, data.id_bolsillo)

        registrar_log(
            db,
            user.id_usuario,
            "Movimiento bolsillo",
            f"{data.tipo} ${resultado.movimiento.monto} -> {bolsillo.nombre}",
            tabla="bolsillo_movimientos",
            commit=False,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    bolsillos_service.aplicar_cambios_redis(resultado.cambios_redis)

    return _serializar_movimiento(resultado.movimiento, bolsillo.nombre, user.nombre)


# ============================================================
# PAGAR DESDE UN BOLSILLO
# ============================================================

@router.post(
    "/pago",
    response_model=MovimientoBolsilloResponse,
)
def hacer_pago_bolsillo(
    data: PagoBolsilloCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    try:
        resultado = bolsillos_service.mover_bolsillo(
            db,
            tipo="pago",
            id_bolsillo=data.id_bolsillo,
            monto=data.monto,
            id_usuario=user.id_usuario,
            motivo=data.motivo,
        )

        bolsillo = db.get(Bolsillo, data.id_bolsillo)

        registrar_log(
            db,
            user.id_usuario,
            "Pago bolsillo",
            f"Pago de ${resultado.movimiento.monto} desde {bolsillo.nombre}",
            tabla="bolsillo_movimientos",
            commit=False,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    return _serializar_movimiento(resultado.movimiento, bolsillo.nombre, user.nombre)


# ============================================================
# TURNO ACTUAL (VISTA PREVIA DEL CIERRE)
# ============================================================

@router.get(
    "/turno-actual",
    response_model=TurnoActualResponse,
)
def turno_actual(
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    resumen = cierres_service.resumen_turno_actual(db)
    nombres_metodos = {m.id_metodo: m.nombre for m in db.query(MetodoPago).all()}
    efectivo = resumen["efectivo"]

    return {
        "id_ultimo_cierre": resumen["id_ultimo_cierre"],
        "turno_ultimo_cierre": resumen["turno_ultimo_cierre"],
        "periodo_desde": resumen["periodo_desde"],
        "total_ventas": resumen["total_ventas"],
        "total_abonos": resumen["total_abonos"],
        "total_gastos": resumen["total_gastos"],
        "cajas": resumen["cajas"],
        "metodos_pago": [
            {
                "id_metodo_pago": id_metodo,
                "nombre": nombres_metodos.get(id_metodo, ""),
                "total_recibido": recibido,
                "total_vueltas": vueltas,
                "total": recibido - vueltas,
            }
            for id_metodo, recibido, vueltas in resumen["metodos_pago"]
        ],
        "efectivo": {
            "efectivo_inicial": efectivo.efectivo_inicial,
            "entradas": efectivo.entradas,
            "salidas": efectivo.salidas,
            "estimado": efectivo.estimado,
            "gastos": efectivo.gastos,
        },
        "disponible_bolsillos": bolsillos_service.disponible_db(db),
    }


# ============================================================
# CIERRES REGISTRADOS
# ============================================================

def _consulta_cierres(db: Session):
    return db.query(CierreDia).options(
        joinedload(CierreDia.arqueos),
        joinedload(CierreDia.metodos_pago),
        joinedload(CierreDia.usuario),
    )


@router.get(
    "/cierres",
    response_model=List[CierreTurnoResponse],
)
def listar_cierres(
    desde: Optional[date] = Query(None, description="Día comercial inicial"),
    hasta: Optional[date] = Query(None, description="Día comercial final"),
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    hoy = hoy_negocio()
    hasta = hasta or hoy
    desde = desde or (hasta - timedelta(days=7))
    _validar_rango(desde, hasta)

    cierres = (
        _consulta_cierres(db)
        .filter(CierreDia.fecha >= desde, CierreDia.fecha <= hasta)
        .order_by(CierreDia.id_cierre.desc())
        .all()
    )

    return [_serializar_cierre(db, cierre) for cierre in cierres]


@router.get(
    "/cierres/{id_cierre}",
    response_model=CierreTurnoResponse,
)
def obtener_cierre(
    id_cierre: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    cierre = _consulta_cierres(db).filter(CierreDia.id_cierre == id_cierre).first()

    if not cierre:
        raise HTTPException(status_code=404, detail="Cierre no encontrado")

    return _serializar_cierre(db, cierre)


# ============================================================
# ACTUALIZAR BOLSILLO
# ============================================================

@router.put(
    "/{id_bolsillo}",
    response_model=BolsilloResponse,
)
def actualizar_bolsillo(
    id_bolsillo: int,
    data: BolsilloUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    try:
        bolsillo = bolsillos_service.obtener_bolsillo_activo(db, id_bolsillo)

        meta_actual = _extraer_meta(bolsillo.descripcion)

        if data.nombre is not None:
            bolsillo.nombre = data.nombre

        if (
            data.descripcion is not None
            or data.color is not None
            or data.icono is not None
        ):
            bolsillo.descripcion = _codificar_meta(
                data.descripcion
                if data.descripcion is not None
                else meta_actual["descripcion"],
                data.color
                if data.color is not None
                else meta_actual["color"],
                data.icono
                if data.icono is not None
                else meta_actual["icono"],
            )

        registrar_log(
            db,
            user.id_usuario,
            "Actualizar bolsillo",
            f"Bolsillo actualizado: {bolsillo.nombre}",
            tabla="bolsillos",
            commit=False,
        )

        db.commit()
        db.refresh(bolsillo)

        return _serializar_bolsillo(bolsillo)

    except Exception:
        db.rollback()
        raise


# ============================================================
# ELIMINAR BOLSILLO
# ============================================================

@router.delete("/{id_bolsillo}")
def eliminar_bolsillo(
    id_bolsillo: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    """Desactiva el bolsillo; su saldo vuelve al disponible."""
    cambios_redis = []

    try:
        bolsillo = bolsillos_service.obtener_bolsillo_activo(db, id_bolsillo)
        saldo_retorno = _decimal(bolsillo.saldo_actual)

        if saldo_retorno > 0:
            resultado = bolsillos_service.mover_bolsillo(
                db,
                tipo="salida",
                id_bolsillo=bolsillo.id_bolsillo,
                monto=saldo_retorno,
                id_usuario=user.id_usuario,
                motivo="Eliminación del bolsillo: saldo devuelto al disponible",
            )
            cambios_redis = resultado.cambios_redis

        bolsillo.activo = False

        registrar_log(
            db,
            user.id_usuario,
            "Eliminar bolsillo",
            f"Bolsillo eliminado: {bolsillo.nombre}. "
            f"Saldo devuelto: ${saldo_retorno}",
            tabla="bolsillos",
            commit=False,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    bolsillos_service.aplicar_cambios_redis(cambios_redis)

    return {
        "detail": "Bolsillo eliminado correctamente",
    }


# ============================================================
# RESUMEN DE VENTAS POR RANGO DE FECHAS
# ============================================================

# "3 × Tinto" (rondas y adicionales sugeridos del POS) o "3 x Tinto".
_PATRON_CANTIDAD = re.compile(r"^\s*(\d{1,4})\s*[×xX]\s+(.+?)\s*$")


def _agrupar_adicionales(filas) -> list:
    """
    Agrupa adicionales por descripción (sin distinguir mayúsculas ni
    espacios). Si la descripción empieza por una cantidad ("3 × Tinto"),
    se agrupa con "Tinto" y suma 3 unidades.
    """
    grupos = {}
    for descripcion, valor in filas:
        texto = " ".join((descripcion or "").split()) or "Sin descripción"
        cantidad = 1
        coincidencia = _PATRON_CANTIDAD.match(texto)
        if coincidencia:
            cantidad = int(coincidencia.group(1)) or 1
            texto = coincidencia.group(2)

        clave = texto.casefold()
        grupo = grupos.setdefault(
            clave,
            {"descripcion": texto, "cantidad": 0, "registros": 0, "total": Decimal("0")},
        )
        grupo["cantidad"] += cantidad
        grupo["registros"] += 1
        grupo["total"] += Decimal(str(valor or 0))

    return sorted(grupos.values(), key=lambda g: g["total"], reverse=True)

@router.get(
    "/cierre-dia",
    response_model=CierreDiaRangoResponse,
    summary="Resumen de ventas por rango de fechas",
)
def cierre_dia(
    desde: Optional[date] = Query(
        None,
        description="Día comercial inicial (YYYY-MM-DD)",
    ),
    hasta: Optional[date] = Query(
        None,
        description="Día comercial final (YYYY-MM-DD)",
    ),
    db: Session = Depends(get_db),
):
    if hasta is None:
        hasta = hoy_negocio()

    if desde is None:
        desde = hasta - timedelta(days=1)

    _validar_rango(desde, hasta)

    inicio, fin = rango_utc_de_dias_negocio(desde, hasta)
    en_periodo = (
        (Venta.fecha_venta >= inicio)
        & (Venta.fecha_venta < fin)
        & (Venta.estado == "pagada")
    )

    cajas = (
        db.query(
            Caja.id_caja,
            Caja.nombre,
            Caja.saldo_actual,
        )
        .filter(Caja.activo.is_(True))
        .order_by(Caja.id_caja.asc())
        .all()
    )

    # Ventas por producto y presentación.
    ventas_productos = (
        db.query(
            Producto.id_producto.label("id_producto"),
            PresentacionProducto.id_presentacion.label("id_presentacion"),
            Producto.nombre.label("producto"),
            PresentacionProducto.nombre.label("presentacion"),
            PresentacionProducto.imagen.label("imagen"),
            func.coalesce(Marca.nombre, "Sin marca").label("marca"),
            func.coalesce(func.sum(DetalleVenta.cantidad), 0).label("cantidad"),
            func.coalesce(func.sum(DetalleVenta.subtotal), 0).label("total"),
        )
        .join(DetalleVenta, DetalleVenta.id_producto == Producto.id_producto)
        .join(
            PresentacionProducto,
            (
                (PresentacionProducto.id_presentacion == DetalleVenta.id_presentacion)
                & (PresentacionProducto.id_producto == DetalleVenta.id_producto)
            ),
        )
        .join(Venta, Venta.id_venta == DetalleVenta.id_venta)
        .outerjoin(Marca, Marca.id_marca == Producto.id_marca)
        .filter(en_periodo)
        .group_by(
            Producto.id_producto,
            PresentacionProducto.id_presentacion,
            Producto.nombre,
            PresentacionProducto.nombre,
            PresentacionProducto.imagen,
            Marca.nombre,
        )
        .order_by(func.sum(DetalleVenta.subtotal).desc())
        .all()
    )

    # Ventas por marca y por categoría: cantidades en unidades base, para
    # no mezclar presentaciones distintas.
    ventas_marcas = (
        db.query(
            func.coalesce(Marca.nombre, "Sin marca").label("marca"),
            func.coalesce(func.sum(DetalleVenta.cantidad_base), 0).label("cantidad"),
            func.coalesce(func.sum(DetalleVenta.subtotal), 0).label("total"),
        )
        .join(Producto, Producto.id_marca == Marca.id_marca)
        .join(DetalleVenta, DetalleVenta.id_producto == Producto.id_producto)
        .join(Venta, Venta.id_venta == DetalleVenta.id_venta)
        .filter(en_periodo)
        .group_by(Marca.id_marca, Marca.nombre)
        .order_by(func.sum(DetalleVenta.subtotal).desc())
        .all()
    )

    ventas_categorias = (
        db.query(
            func.coalesce(Categoria.nombre, "Sin categoría").label("categoria"),
            func.coalesce(func.sum(DetalleVenta.cantidad_base), 0).label("cantidad"),
            func.coalesce(func.sum(DetalleVenta.subtotal), 0).label("total"),
        )
        .join(Marca, Marca.id_categoria == Categoria.id_categoria)
        .join(Producto, Producto.id_marca == Marca.id_marca)
        .join(DetalleVenta, DetalleVenta.id_producto == Producto.id_producto)
        .join(Venta, Venta.id_venta == DetalleVenta.id_venta)
        .filter(en_periodo)
        .group_by(Categoria.id_categoria, Categoria.nombre)
        .order_by(func.sum(DetalleVenta.subtotal).desc())
        .all()
    )

    # Adicionales de ventas pagadas (las deudas no cuentan como venta).
    adicionales = (
        db.query(ConceptoCobro.descripcion, ConceptoCobro.valor)
        .join(Venta, Venta.id_venta == ConceptoCobro.id_venta)
        .filter(en_periodo, ConceptoCobro.tipo == "adicional")
        .all()
    )

    return {
        "desde": desde,
        "hasta": hasta,
        "ventas_por_adicional": _agrupar_adicionales(adicionales),
        "cajas": [
            {
                "id_caja": caja.id_caja,
                "nombre": caja.nombre,
                "saldo_actual": caja.saldo_actual,
            }
            for caja in cajas
        ],
        "ventas_por_producto": [
            {
                "id_producto": venta.id_producto,
                "id_presentacion": venta.id_presentacion,
                "producto": venta.producto,
                "presentacion": venta.presentacion,
                "imagen": venta.imagen,
                "marca": venta.marca,
                "cantidad": venta.cantidad,
                "total": venta.total,
            }
            for venta in ventas_productos
        ],
        "ventas_por_marca": [
            {
                "marca": venta.marca,
                "cantidad": venta.cantidad,
                "total": venta.total,
            }
            for venta in ventas_marcas
        ],
        "ventas_por_categoria": [
            {
                "categoria": venta.categoria,
                "cantidad": venta.cantidad,
                "total": venta.total,
            }
            for venta in ventas_categorias
        ],
    }


# ============================================================
# REGISTRAR CIERRE DE TURNO
# ============================================================

@router.post(
    "/cierre-dia",
    response_model=CierreTurnoResponse,
)
def guardar_cierre_turno(
    data: CierreTurnoCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    """
    Cierre de turno (mañana o noche) de las tres cajas.
    El envío a bolsillos (solo noche) se suma a Redis después del commit.
    """
    efectivo_contado = None

    if data.efectivo_contado is not None:
        contado = {
            CAJA_PRINCIPAL: data.efectivo_contado.principal,
            CAJA_RECARGAS: data.efectivo_contado.recargas,
            CAJA_CHANCE: data.efectivo_contado.chance,
        }
        # Solo las cajas contadas.
        efectivo_contado = {k: v for k, v in contado.items() if v is not None} or None

    try:
        resultado = cierres_service.registrar_cierre(
            db,
            turno=data.turno,
            id_usuario=user.id_usuario,
            monto_envio_bolsillos=data.monto_envio_bolsillos,
            efectivo_contado=efectivo_contado,
            observaciones=data.observaciones,
        )

        cierre = resultado.cierre

        registrar_log(
            db,
            user.id_usuario,
            "Cierre de turno",
            f"Cierre {cierre.id_cierre} ({cierre.turno}) del {cierre.fecha}. "
            f"Enviado a bolsillos: ${cierre.total_enviado_bolsillos}",
            tabla="cierres_dia",
            commit=False,
        )

        db.commit()

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Otro cierre se registró al mismo tiempo. Consulte el último cierre e intente de nuevo.",
        )

    except Exception:
        db.rollback()
        raise

    bolsillos_service.aplicar_cambios_redis(resultado.cambios_redis)

    cierre = _consulta_cierres(db).filter(CierreDia.id_cierre == cierre.id_cierre).first()

    return _serializar_cierre(db, cierre)
