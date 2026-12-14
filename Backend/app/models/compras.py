from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    DECIMAL,
    Enum,
    TIMESTAMP,
    DateTime,
    ForeignKey
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base

class Compra(Base):
    __tablename__ = "compras"

    id_compra = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    id_proveedor = Column(
        Integer,
        ForeignKey("proveedores.id_proveedor"),
        nullable=True
    )

    fecha_pedido = Column(
        TIMESTAMP,
        nullable=False,
        server_default=func.now()
    )

    fecha_recepcion = Column(
        TIMESTAMP,
        nullable=True
    )

    fecha_entrega = Column(
        TIMESTAMP,
        nullable=True
    )

    numero_factura = Column(
        String(100),
        nullable=True
    )

    archivo_factura = Column(
        String(255),
        nullable=True
    )

    estado_pedido = Column(
        Enum(
            "pendiente",
            "cancelada",
            "completada",
            name="estado_pedido_compra"
        ),
        nullable=False,
        default="pendiente"
    )

    estado_recepcion = Column(
        Enum(
            "pendiente",
            "parcial",
            "completa",
            name="estado_recepcion_compra"
        ),
        nullable=False,
        default="pendiente"
    )

    estado_pago = Column(
        Enum(
            "pendiente",
            "parcial",
            "pagada",
            "credito",
            name="estado_pago_compra"
        ),
        nullable=False,
        default="pendiente"
    )

    total = Column(
        DECIMAL(12, 2),
        nullable=False,
        default=0
    )

    observaciones = Column(Text)

    # Operaciones hechas sin conexión (PLAN_OFFLINE.md, sección 2.5):
    # - clave_operacion: la genera el dispositivo una sola vez; si llega repetida se
    #   devuelve el registro ya creado (sin duplicar).
    # - id_dispositivo: instalación desde la que se creó (si envió una cabecera válida).
    # - fecha_registro_dispositivo: hora del dispositivo al registrarla sin conexión, en
    #   UTC. Solo informativa: la fecha oficial es la del servidor.
    clave_operacion = Column(String(100), unique=True, nullable=True)

    id_dispositivo = Column(
        Integer,
        ForeignKey("dispositivos.id_dispositivo"),
        nullable=True
    )

    fecha_registro_dispositivo = Column(DateTime, nullable=True)

    proveedor = relationship(
        "Proveedor",
        back_populates="compras"
    )

    detalles = relationship(
        "DetalleCompra",
        back_populates="compra",
        cascade="all, delete-orphan"
    )

    pagos = relationship(
        "PagoCompra",
        back_populates="compra",
        cascade="all, delete-orphan"
    )

    libro_mayor = relationship(
        "LibroMayor",
        back_populates="compra"
    )

    compensaciones = relationship(
        "Compensacion",
        back_populates="compra"
    )

    devoluciones = relationship(
        "DevolucionCompra",
        back_populates="compra"
    )