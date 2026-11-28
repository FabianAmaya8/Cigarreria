from sqlalchemy import Column, Integer, String, DECIMAL, Boolean, CheckConstraint
from sqlalchemy.orm import relationship
from app.database import Base


class Caja(Base):
    """
    Caja contable: Principal (1), Chance (2) o Recargas (3).

    saldo_actual solo lo modifica services/dinero_service.py, que
    registra el movimiento en libro_mayor en la misma transacción.
    Solo una caja con permite_negativo puede quedar en negativo
    (Principal, por transferencias contables de deudas).
    """

    __tablename__ = "cajas"

    id_caja = Column(
        Integer,
        primary_key=True,
        autoincrement=True
    )

    nombre = Column(
        String(100),
        nullable=False
    )

    saldo_inicial = Column(
        DECIMAL(12, 2),
        nullable=False,
        default=0
    )

    saldo_actual = Column(
        DECIMAL(12, 2),
        nullable=False,
        default=0
    )

    permite_negativo = Column(
        Boolean,
        nullable=False,
        default=False
    )

    activo = Column(
        Boolean,
        default=True
    )

    __table_args__ = (
        CheckConstraint(
            "permite_negativo = TRUE OR saldo_actual >= 0",
            name="chk_cajas_saldo_no_negativo"
        ),
    )

    compensaciones = relationship(
        "Compensacion",
        back_populates="caja"
    )
