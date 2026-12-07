"""
Cajas: saldos, ajustes y reversiones (REGLAS.md §6, §11 y §13).

    - Consulta de saldos y verificación contra el libro mayor (staff).
    - Ajustes manuales de saldo: solo administrador (regla F7). Se usan,
      por ejemplo, para corregir explícitamente una diferencia de cierre.
    - Reversión de un movimiento: solo administrador. Por ahora solo se
      permite revertir pagos a terceros y ajustes; las operaciones con
      registros asociados (ventas, deudas, envíos, compras) se corrigen
      con su propio flujo para no dejar registros incoherentes.
"""
from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session, aliased

from app.core.permissions import require_admin, require_staff
from app.database import get_db
from app.core.tiempo import rango_utc_de_dias_negocio
from app.models.bolsillo import Bolsillo
from app.models.cajas import Caja
from app.models.proveedores import Proveedor
from app.models.libro_mayor import LibroMayor
from app.models.usuarios import Usuario
from app.services import bolsillos_service
from app.services import dinero_service as dinero
from app.utils.registrar_logs import registrar_log


router = APIRouter(
    prefix="/api/cajas",
    tags=["Cajas"],
)

TIPOS_REVERSIBLES = {"pago_tercero", "ajuste"}


# ===========================
# Esquemas
# ===========================
class CajaSaldoResponse(BaseModel):
    id_caja: int
    nombre: str
    saldo_actual: Decimal
    saldo_segun_libro: Decimal
    coincide: bool
    permite_negativo: bool


class EnvioBolsillosCreate(BaseModel):
    # Solo Chance (2) o Recargas (3); Principal envía en el cierre nocturno.
    id_caja: int
    monto: Decimal = Field(gt=0)
    motivo: Optional[str] = Field(default=None, max_length=255)
    clave_operacion: str = Field(min_length=8, max_length=80)


class AjusteCajaCreate(BaseModel):
    id_caja: int
    # Positivo aumenta la caja; negativo la disminuye.
    monto: Decimal
    motivo: str = Field(min_length=3, max_length=255)
    # Opcional: cierre que originó el ajuste (diferencia de conteo).
    id_cierre: Optional[int] = None
    clave_operacion: Optional[str] = Field(default=None, max_length=80)


class ReversionCreate(BaseModel):
    motivo: str = Field(min_length=3, max_length=255)


class MovimientoCajaResponse(BaseModel):
    id_movimiento: int
    tipo_movimiento: str
    origen_tipo: str
    origen_id: Optional[int] = None
    destino_tipo: str
    destino_id: Optional[int] = None
    monto: Decimal
    concepto: Optional[str] = None
    id_movimiento_revertido: Optional[int] = None


class MovimientoLibroItem(BaseModel):
    id_movimiento: int
    fecha: Optional[datetime] = None
    tipo_movimiento: str
    naturaleza: str
    origen_tipo: str
    origen_id: Optional[int] = None
    origen_nombre: Optional[str] = None
    destino_tipo: str
    destino_id: Optional[int] = None
    destino_nombre: Optional[str] = None
    monto: Decimal
    concepto: Optional[str] = None
    observaciones: Optional[str] = None
    estado: str
    referencia_tipo: Optional[str] = None
    referencia_id: Optional[int] = None
    id_movimiento_revertido: Optional[int] = None
    # Ya tiene una reversión registrada.
    revertido: bool
    # El administrador puede revertirlo (pago a tercero o ajuste vigente).
    reversible: bool
    # Con filtro de caja: "entrada" o "salida" respecto a esa caja.
    sentido: Optional[str] = None
    id_usuario: Optional[int] = None
    usuario: Optional[str] = None
    imgUsuario: Optional[str] = None


class MovimientosLibroResponse(BaseModel):
    total: int
    pagina: int
    limite: int
    items: List[MovimientoLibroItem]


ETIQUETAS_EXTREMO = {
    "externo": "Cliente / externo",
    "ajuste": "Ajuste",
    "disponible_bolsillos": "Disponible de bolsillos",
    "gasto": "Gasto",
}


def _nombres_extremos(db: Session, movimientos) -> dict:
    """{(tipo, id): nombre} para cajas, bolsillos y proveedores de los movimientos."""
    ids = {"caja": set(), "bolsillo": set(), "proveedor": set()}
    for m in movimientos:
        for tipo, ident in ((m.origen_tipo, m.origen_id), (m.destino_tipo, m.destino_id)):
            if tipo in ids and ident:
                ids[tipo].add(ident)
    nombres = {}
    for tipo, modelo, columna in (
        ("caja", Caja, Caja.id_caja),
        ("bolsillo", Bolsillo, Bolsillo.id_bolsillo),
        ("proveedor", Proveedor, Proveedor.id_proveedor),
    ):
        if ids[tipo]:
            for ident, nombre in db.query(columna, modelo.nombre).filter(columna.in_(ids[tipo])).all():
                nombres[(tipo, ident)] = nombre
    return nombres


def _serializar(movimiento: LibroMayor) -> MovimientoCajaResponse:
    return MovimientoCajaResponse(
        id_movimiento=movimiento.id_movimiento,
        tipo_movimiento=movimiento.tipo_movimiento,
        origen_tipo=movimiento.origen_tipo,
        origen_id=movimiento.origen_id,
        destino_tipo=movimiento.destino_tipo,
        destino_id=movimiento.destino_id,
        monto=movimiento.monto,
        concepto=movimiento.concepto,
        id_movimiento_revertido=movimiento.id_movimiento_revertido,
    )


# ===========================
# Endpoints
# ===========================
@router.get("/", response_model=List[CajaSaldoResponse])
def listar_cajas(
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    consistencia = dinero.verificar_consistencia_cajas(db)
    cajas = db.query(Caja).order_by(Caja.id_caja).all()

    return [
        CajaSaldoResponse(
            id_caja=caja.id_caja,
            nombre=caja.nombre,
            saldo_actual=consistencia[caja.id_caja]["saldo_actual"],
            saldo_segun_libro=consistencia[caja.id_caja]["saldo_libro"],
            coincide=consistencia[caja.id_caja]["coincide"],
            permite_negativo=caja.permite_negativo,
        )
        for caja in cajas
    ]


@router.get("/movimientos", response_model=MovimientosLibroResponse)
def listar_movimientos_libro(
    id_caja: Optional[int] = Query(None, description="Movimientos que entran o salen de esta caja"),
    desde: Optional[date] = Query(None, description="Día del negocio inicial (incluido)"),
    hasta: Optional[date] = Query(None, description="Día del negocio final (incluido)"),
    tipo: Optional[str] = Query(None, description="tipo_movimiento"),
    id_usuario: Optional[int] = None,
    pagina: int = Query(1, ge=1),
    limite: int = Query(50, ge=1, le=1000),
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    """Libro mayor filtrable y paginado (historial de cajas y pantalla de libro mayor)."""
    if desde and hasta and desde > hasta:
        raise HTTPException(status_code=400, detail="La fecha inicial no puede ser mayor que la final")

    Reversion = aliased(LibroMayor)
    consulta = (
        db.query(LibroMayor, Usuario.nombre, Usuario.imagen, Reversion.id_movimiento)
        .outerjoin(Usuario, Usuario.id_usuario == LibroMayor.id_usuario)
        .outerjoin(Reversion, Reversion.id_movimiento_revertido == LibroMayor.id_movimiento)
    )
    if id_caja:
        consulta = consulta.filter(or_(
            and_(LibroMayor.origen_tipo == "caja", LibroMayor.origen_id == id_caja),
            and_(LibroMayor.destino_tipo == "caja", LibroMayor.destino_id == id_caja),
        ))
    if desde or hasta:
        inicio, fin = rango_utc_de_dias_negocio(desde or hasta, hasta or desde)
        consulta = consulta.filter(LibroMayor.fecha >= inicio, LibroMayor.fecha < fin)
    if tipo:
        consulta = consulta.filter(LibroMayor.tipo_movimiento == tipo)
    if id_usuario:
        consulta = consulta.filter(LibroMayor.id_usuario == id_usuario)

    total = consulta.order_by(None).count()
    filas = (
        consulta.order_by(LibroMayor.fecha.desc(), LibroMayor.id_movimiento.desc())
        .offset((pagina - 1) * limite)
        .limit(limite)
        .all()
    )
    nombres = _nombres_extremos(db, [fila[0] for fila in filas])

    def nombre(tipo_extremo, ident):
        return nombres.get((tipo_extremo, ident)) or ETIQUETAS_EXTREMO.get(tipo_extremo)

    items = []
    for movimiento, usuario, imgUsuario, id_reversion in filas:
        revertido = id_reversion is not None
        sentido = None
        if id_caja:
            sentido = "salida" if (movimiento.origen_tipo == "caja" and movimiento.origen_id == id_caja) else "entrada"
        items.append({
            "id_movimiento": movimiento.id_movimiento,
            "fecha": movimiento.fecha,
            "tipo_movimiento": movimiento.tipo_movimiento,
            "naturaleza": movimiento.naturaleza,
            "origen_tipo": movimiento.origen_tipo,
            "origen_id": movimiento.origen_id,
            "origen_nombre": nombre(movimiento.origen_tipo, movimiento.origen_id),
            "destino_tipo": movimiento.destino_tipo,
            "destino_id": movimiento.destino_id,
            "destino_nombre": nombre(movimiento.destino_tipo, movimiento.destino_id),
            "monto": movimiento.monto,
            "concepto": movimiento.concepto,
            "observaciones": movimiento.observaciones,
            "estado": movimiento.estado,
            "referencia_tipo": movimiento.referencia_tipo,
            "referencia_id": movimiento.referencia_id,
            "id_movimiento_revertido": movimiento.id_movimiento_revertido,
            "revertido": revertido,
            "reversible": (
                movimiento.tipo_movimiento in TIPOS_REVERSIBLES
                and movimiento.estado == "activo"
                and not revertido
                and movimiento.id_movimiento_revertido is None
            ),
            "sentido": sentido,
            "id_usuario": movimiento.id_usuario,
            "usuario": usuario,
            "imgUsuario": imgUsuario
        })

    return {"total": total, "pagina": pagina, "limite": limite, "items": items}


@router.post("/envio-bolsillos", response_model=MovimientoCajaResponse)
def enviar_a_bolsillos(
    data: EnvioBolsillosCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    """
    Envía dinero de Chance o Recargas al disponible de bolsillos (decisión P1,
    administrador y vendedor, en cualquier momento). No puede superar el saldo de
    la caja (Chance y Recargas no quedan en negativo) y se aplica una sola vez por
    clave de operación. Redis se actualiza solo después de confirmar en MySQL.
    """
    if data.id_caja not in (dinero.CAJA_CHANCE, dinero.CAJA_RECARGAS):
        raise HTTPException(
            status_code=400,
            detail="Solo se envía a bolsillos desde Chance o Recargas; Principal lo hace en el cierre nocturno",
        )

    try:
        dinero.bloquear_cajas(db, [data.id_caja])
        movimiento = dinero.debitar_caja(
            db,
            id_caja=data.id_caja,
            monto=data.monto,
            tipo="envio_bolsillos",
            id_usuario=user.id_usuario,
            destino_tipo=bolsillos_service.DISPONIBLE,
            referencia_tipo="caja",
            referencia_id=data.id_caja,
            concepto="Envío a bolsillos desde la caja",
            observaciones=data.motivo,
            clave_operacion=f"envio_caja:{data.clave_operacion}",
        )
        registrar_log(
            db,
            user.id_usuario,
            "Envío a bolsillos",
            f"Envío de ${data.monto} desde la caja {data.id_caja} al disponible de bolsillos",
            tabla="libro_mayor",
            commit=False,
        )
        db.commit()
        db.refresh(movimiento)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Este envío ya fue registrado")
    except Exception:
        db.rollback()
        raise

    bolsillos_service.aplicar_cambios_redis(
        [bolsillos_service.CambioDisponible(id_movimiento=movimiento.id_movimiento, variacion=movimiento.monto)]
    )
    return _serializar(movimiento)


@router.post("/ajustes", response_model=MovimientoCajaResponse)
def registrar_ajuste(
    data: AjusteCajaCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_admin),
):
    try:
        movimiento = dinero.registrar_ajuste(
            db,
            id_caja=data.id_caja,
            monto=data.monto,
            id_usuario=user.id_usuario,
            motivo=data.motivo,
            referencia_tipo="cierre" if data.id_cierre else None,
            referencia_id=data.id_cierre,
            clave_operacion=f"ajuste:{data.clave_operacion}" if data.clave_operacion else None,
        )

        registrar_log(
            db,
            user.id_usuario,
            "Ajuste de caja",
            f"Ajuste de ${data.monto} en la caja {data.id_caja}: {data.motivo}",
            tabla="libro_mayor",
            commit=False,
        )

        db.commit()
        db.refresh(movimiento)

        return _serializar(movimiento)

    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="El ajuste ya fue registrado anteriormente")

    except Exception:
        db.rollback()
        raise


@router.post("/movimientos/{id_movimiento}/revertir", response_model=MovimientoCajaResponse)
def revertir_movimiento(
    id_movimiento: int,
    data: ReversionCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_admin),
):
    original = db.get(LibroMayor, id_movimiento)

    if not original:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado")

    if original.tipo_movimiento not in TIPOS_REVERSIBLES:
        raise HTTPException(
            status_code=400,
            detail="Este tipo de movimiento no se revierte desde aquí; use el flujo de su operación",
        )

    try:
        reversion = dinero.revertir_movimiento(
            db,
            id_movimiento=id_movimiento,
            id_usuario=user.id_usuario,
            motivo=data.motivo,
        )

        registrar_log(
            db,
            user.id_usuario,
            "Reversión de movimiento",
            f"Reversión del movimiento {id_movimiento}: {data.motivo}",
            tabla="libro_mayor",
            commit=False,
        )

        db.commit()
        db.refresh(reversion)

        return _serializar(reversion)

    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="El movimiento ya fue revertido")

    except Exception:
        db.rollback()
        raise
