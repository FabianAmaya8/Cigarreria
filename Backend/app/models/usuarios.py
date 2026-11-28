from sqlalchemy import Column, Integer, String, Boolean, ForeignKey
from sqlalchemy.orm import relationship
from app.database import Base

class Usuario(Base):
    __tablename__ = "usuarios"

    id_usuario = Column(Integer, primary_key=True, autoincrement=True)
    nombre = Column(String(100), nullable=False)
    usuario = Column(String(50), unique=True, nullable=False)
    contrasena = Column(String(255), nullable=False)
    # Opcional: UNIQUE permite varios NULL.
    correo = Column(String(100), unique=True, nullable=True)
    imagen = Column(String(255))
    rol = Column(Integer, ForeignKey("roles.id_rol"))
    activo = Column(Boolean, default=True)

    debe_cambiar_contrasena = Column(
        Boolean,
        nullable=False,
        default=False,
        server_default="0",
    )

    rol_rel = relationship("Rol", back_populates="usuarios")
    # Deudas en las que el usuario es el cliente deudor.
    deudas = relationship(
        "Deuda",
        back_populates="usuario",
        foreign_keys="Deuda.id_usuario"
    )
    pagos_compra = relationship( "PagoCompra" )
    movimientos_libro_mayor = relationship( "LibroMayor")
    compensaciones = relationship( "Compensacion" )
    devoluciones_compra = relationship( "DevolucionCompra" )