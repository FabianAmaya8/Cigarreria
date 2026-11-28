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
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.permissions import require_admin, require_staff
from app.database import get_db
from app.models.cajas import Caja
from app.models.libro_mayor import LibroMayor
from app.models.usuarios import Usuario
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
