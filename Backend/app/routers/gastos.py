"""
Gastos pagados con dinero de la caja Principal (REGLAS.md §8.9).

    - Listar y registrar: administrador y vendedor.
    - Anular: solo administrador (movimiento inverso; nada se borra).
"""
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.permissions import require_admin, require_staff
from app.core.tiempo import rango_utc_de_dias_negocio
from app.database import get_db
from app.models.gastos import Gasto
from app.models.metodos_pago import MetodoPago
from app.models.usuarios import Usuario
from app.schemas.gastos import GastoAnular, GastoCreate, GastoResponse, GastosListaResponse
from app.services import gastos_service
from app.services.dinero_service import a_decimal
from app.utils.registrar_logs import registrar_log


router = APIRouter(
    prefix="/api/gastos",
    tags=["Gastos"],
)


def _serializar(gasto: Gasto) -> dict:
    return {
        "id_gasto": gasto.id_gasto,
        "fecha": gasto.fecha,
        "descripcion": gasto.descripcion,
        "monto": gasto.monto,
        "id_metodo": gasto.id_metodo,
        "metodo": gasto.metodo.nombre if gasto.metodo else None,
        "es_efectivo": bool(gasto.metodo and gasto.metodo.es_efectivo),
        "id_usuario": gasto.id_usuario,
        "usuario": gasto.usuario.nombre if gasto.usuario else None,
        "estado": gasto.estado,
        "id_movimiento": gasto.id_movimiento,
        "fecha_anulacion": gasto.fecha_anulacion,
        "usuario_anulacion": gasto.usuario_anulacion.nombre if gasto.usuario_anulacion else None,
        "motivo_anulacion": gasto.motivo_anulacion,
    }


@router.get("", response_model=GastosListaResponse)
def listar_gastos(
    desde: Optional[date] = Query(None, description="Día del negocio inicial (incluido)"),
    hasta: Optional[date] = Query(None, description="Día del negocio final (incluido)"),
    estado: Optional[Literal["activo", "anulado"]] = None,
    buscar: Optional[str] = Query(None, max_length=100, description="Texto en la descripción"),
    pagina: int = Query(1, ge=1),
    limite: int = Query(50, ge=1, le=500),
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    if desde and hasta and desde > hasta:
        raise HTTPException(status_code=400, detail="La fecha inicial no puede ser mayor que la final")

    filtros = []
    if desde or hasta:
        inicio, fin = rango_utc_de_dias_negocio(desde or hasta, hasta or desde)
        filtros += [Gasto.fecha >= inicio, Gasto.fecha < fin]
    if buscar and buscar.strip():
        filtros.append(Gasto.descripcion.ilike(f"%{buscar.strip()}%"))

    filtros_lista = filtros + ([Gasto.estado == estado] if estado else [])

    consulta = db.query(Gasto).filter(*filtros_lista)
    total = consulta.count()
    items = (
        consulta.options(
            joinedload(Gasto.metodo),
            joinedload(Gasto.usuario),
            joinedload(Gasto.usuario_anulacion),
        )
        .order_by(Gasto.fecha.desc(), Gasto.id_gasto.desc())
        .offset((pagina - 1) * limite)
        .limit(limite)
        .all()
    )

    # Totales solo de los vigentes (los anulados no cuentan como gasto).
    por_metodo = (
        db.query(MetodoPago.id_metodo, MetodoPago.nombre, func.coalesce(func.sum(Gasto.monto), 0))
        .join(Gasto, Gasto.id_metodo == MetodoPago.id_metodo)
        .filter(*filtros, Gasto.estado == "activo")
        .group_by(MetodoPago.id_metodo, MetodoPago.nombre)
        .order_by(MetodoPago.id_metodo)
        .all()
    )

    return {
        "total": total,
        "pagina": pagina,
        "limite": limite,
        "total_monto": sum((a_decimal(t) for _, _, t in por_metodo), a_decimal(0)),
        "por_metodo": [
            {"id_metodo": i, "metodo": nombre, "total": a_decimal(t)}
            for i, nombre, t in por_metodo
        ],
        "items": [_serializar(gasto) for gasto in items],
    }


@router.post("", response_model=GastoResponse)
def registrar_gasto(
    data: GastoCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_staff),
):
    try:
        gasto = gastos_service.registrar_gasto(
            db,
            descripcion=data.descripcion,
            monto=data.monto,
            id_metodo=data.id_metodo,
            id_usuario=user.id_usuario,
            clave_operacion=data.clave_operacion,
        )

        registrar_log(
            db,
            user.id_usuario,
            "Gasto",
            f"Gasto de ${gasto.monto} desde la caja Principal: {gasto.descripcion}",
            tabla="gastos",
            commit=False,
        )

        db.commit()
        db.refresh(gasto)
        return _serializar(gasto)

    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="El gasto ya fue registrado anteriormente")

    except Exception:
        db.rollback()
        raise


@router.post("/{id_gasto}/anular", response_model=GastoResponse)
def anular_gasto(
    id_gasto: int,
    data: GastoAnular,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_admin),
):
    try:
        gasto = gastos_service.anular_gasto(
            db,
            id_gasto=id_gasto,
            id_usuario=user.id_usuario,
            motivo=data.motivo,
        )

        registrar_log(
            db,
            user.id_usuario,
            "Anulación de gasto",
            f"Anulación del gasto {id_gasto} (${gasto.monto}): {data.motivo}",
            tabla="gastos",
            commit=False,
        )

        db.commit()
        db.refresh(gasto)
        return _serializar(gasto)

    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="El gasto ya fue anulado")

    except Exception:
        db.rollback()
        raise
