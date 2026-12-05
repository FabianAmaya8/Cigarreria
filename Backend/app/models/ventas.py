from sqlalchemy import Column, Integer, String, Text, DECIMAL, Enum, TIMESTAMP, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class Venta(Base):
    """
    Venta del POS.

    total = total neto general (productos + adicionales + recargas
    + chance). La distribución en cajas se registra en libro_mayor
    según el concepto; los pagos por método en pagos_venta.
    clave_operacion = token de la mesa (evita registrar dos veces).
    vueltas = lo devuelto al cliente (informativo: recibo e historial).
    El efectivo estimado y los cierres usan las filas 'vuelto' de
    pagos_venta, no este campo. Recibido = total + vueltas.
    """

    __tablename__ = "ventas"

    id_venta = Column(Integer, primary_key=True, autoincrement=True)
    id_usuario = Column(Integer, ForeignKey("usuarios.id_usuario"))
    fecha_venta = Column(TIMESTAMP, server_default=func.now())
    total = Column(DECIMAL(12, 2), nullable=False, default=0)
    vueltas = Column(DECIMAL(12, 2), nullable=False, default=0, server_default="0")
    estado = Column(Enum("pendiente", "pagada", "cancelada", "fiada"))
    observaciones = Column(Text)
    clave_operacion = Column(String(100), unique=True, nullable=True)

    detalles = relationship("DetalleVenta", back_populates="venta", cascade="all, delete-orphan")
    pagos = relationship("PagoVenta", back_populates="venta")
    conceptos = relationship("ConceptoCobro", back_populates="venta")
