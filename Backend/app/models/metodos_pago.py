from sqlalchemy import Column, Integer, String, Boolean
from app.database import Base


class MetodoPago(Base):
    """
    Método de pago informativo (no determina la caja de destino).
    es_efectivo identifica los métodos que cuentan como efectivo físico
    para el efectivo estimado del turno.
    """

    __tablename__ = "metodos_pago"

    id_metodo = Column(Integer, primary_key=True, autoincrement=True)
    nombre = Column(String(50), nullable=False, unique=True)
    es_efectivo = Column(Boolean, nullable=False, default=False)
    activo = Column(Boolean, nullable=False, default=True)
