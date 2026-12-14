import os

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import URL
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

USER_SQL = os.getenv("User_Sql")
PASS_SQL = os.getenv("Pass_Sql")
HOST_SQL = os.getenv("Host_Sql")
PUERTO_SQL = os.getenv("Puerto_Sql")
DATABASE_SQL = os.getenv("Database_Sql")

# URL.create escapa correctamente caracteres especiales de la contraseña.
DATABASE_URL = URL.create(
    drivername="mysql+pymysql",
    username=USER_SQL,
    password=PASS_SQL,
    host=HOST_SQL,
    port=int(PUERTO_SQL or 3306),
    database=DATABASE_SQL,
)

# SQL_ECHO=true solo para depuración: imprime todo el SQL y sus parámetros.
SQL_ECHO = os.getenv("SQL_ECHO", "false").lower() in ("1", "true", "yes")

engine = create_engine(
    DATABASE_URL,
    echo=SQL_ECHO,
    pool_pre_ping=True,   # detecta conexiones cerradas por MySQL
    pool_recycle=1800,    # renueva conexiones cada 30 min
    # Sesión siempre en UTC: TIMESTAMP y NOW() se interpretan en UTC sin
    # depender de la configuración del servidor (ver core/tiempo.py).
    connect_args={"init_command": "SET time_zone = '+00:00'"},
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()

# Avisos de cambios a los dispositivos conectados (PLAN_OFFLINE.md, fase A1).
# Import tardío: core.sincronizacion no depende de este módulo.
from app.core.sincronizacion import registrar_eventos  # noqa: E402

registrar_eventos(SessionLocal)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
