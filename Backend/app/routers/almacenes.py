from typing import List

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.almacenes import Almacen
from app.schemas.almacenes import AlmacenResponse

router = APIRouter(prefix="/api/almacenes", tags=["Almacenes"])


@router.get("/", response_model=List[AlmacenResponse])
def listar_almacenes(
    incluir_inactivos: bool = Query(False, description="Incluye los almacenes desactivados"),
    db: Session = Depends(get_db),
):
    """Lista los almacenes para que el frontend no los escriba a mano."""
    consulta = db.query(Almacen)
    if not incluir_inactivos:
        consulta = consulta.filter(Almacen.activo.is_(True))
    return consulta.order_by(Almacen.id_almacen).all()
