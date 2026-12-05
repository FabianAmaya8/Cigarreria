from sqlalchemy import (
    Column,
    Integer,
    BigInteger,
    SmallInteger,
    Date,
    DECIMAL,
    Enum,
    Text,
    TIMESTAMP,
    ForeignKey,
    Computed,
    CheckConstraint
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class CierreDia(Base):
    """
    Cabecera de un cierre de turno (mañana o noche).

    - Varios cierres por día comercial (fecha en America/Bogota).
    - Encadenados: id_cierre_anterior es único y solo puede existir un
      primer cierre (marca_primer_cierre).
    - id_movimiento_hasta: último movimiento de libro_mayor incluido.
    - Envío a bolsillos: solo en la noche, desde Principal.
    - Efectivo: estimado = inicial + entradas - salidas (en efectivo).
      El conteo físico es opcional, por caja y en ambos turnos; el total
      y la diferencia solo se guardan si se cuentan las tres cajas:
      diferencia_efectivo = efectivo_contado_total - efectivo_estimado.
    El detalle por caja está en arqueos_caja y la composición por
    método en cierre_metodos_pago.
    """

    __tablename__ = "cierres_dia"

    id_cierre = Column(Integer, primary_key=True, autoincrement=True)

    turno = Column(
        Enum("manana", "noche", name="turno_cierre"),
        nullable=False
    )

    fecha = Column(Date, nullable=False)

    periodo_desde = Column(TIMESTAMP, nullable=True)

    periodo_hasta = Column(TIMESTAMP, nullable=False)

    id_movimiento_hasta = Column(
        BigInteger,
        ForeignKey("libro_mayor.id_movimiento"),
        nullable=True
    )

    id_cierre_anterior = Column(
        Integer,
        ForeignKey("cierres_dia.id_cierre"),
        unique=True,
        nullable=True
    )

    total_ventas = Column(DECIMAL(12, 2), nullable=False, default=0)
    total_abonos = Column(DECIMAL(12, 2), nullable=False, default=0)
    # Gastos vigentes del turno (REGLAS §8.9).
    total_gastos = Column(DECIMAL(12, 2), nullable=False, default=0, server_default="0")

    cantidad_a_dejar = Column(DECIMAL(12, 2), nullable=True)
    total_enviado_bolsillos = Column(DECIMAL(12, 2), nullable=False, default=0)

    efectivo_inicial = Column(DECIMAL(12, 2), nullable=False, default=0)
    entradas_efectivo = Column(DECIMAL(12, 2), nullable=False, default=0)
    salidas_efectivo = Column(DECIMAL(12, 2), nullable=False, default=0)
    efectivo_estimado = Column(DECIMAL(12, 2), nullable=False, default=0)
    efectivo_contado_total = Column(DECIMAL(12, 2), nullable=True)
    diferencia_efectivo = Column(DECIMAL(12, 2), nullable=True)

    id_usuario = Column(
        Integer,
        ForeignKey("usuarios.id_usuario"),
        nullable=False
    )

    fecha_cierre = Column(TIMESTAMP, server_default=func.now())

    observaciones = Column(Text)

    marca_primer_cierre = Column(
        SmallInteger,
        Computed(
            "CASE WHEN id_cierre_anterior IS NULL THEN 1 ELSE NULL END",
            persisted=True
        ),
        unique=True
    )

    __table_args__ = (
        CheckConstraint(
            "total_enviado_bolsillos >= 0",
            name="chk_cierres_dia_envio"
        ),
        CheckConstraint(
            "turno = 'noche' OR (total_enviado_bolsillos = 0 "
            "AND cantidad_a_dejar IS NULL)",
            name="chk_cierres_dia_manana"
        ),
        CheckConstraint(
            "(efectivo_contado_total IS NULL) = (diferencia_efectivo IS NULL)",
            name="chk_cierres_dia_conteo"
        ),
    )

    usuario = relationship("Usuario")

    cierre_anterior = relationship(
        "CierreDia",
        remote_side=[id_cierre],
        uselist=False
    )

    arqueos = relationship(
        "ArqueoCaja",
        back_populates="cierre",
        order_by="ArqueoCaja.id_caja"
    )

    metodos_pago = relationship(
        "CierreMetodoPago",
        back_populates="cierre"
    )
