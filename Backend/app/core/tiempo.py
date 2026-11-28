"""
Manejo de fechas y horas.

Regla del proyecto:
    - Los instantes se guardan en UTC, sin zona (columnas TIMESTAMP con
      la sesión de MySQL fijada en UTC en database.py).
    - El día comercial y los periodos se calculan en America/Bogota.
    - No se usa datetime.now() ni date.today() directamente, porque
      dependen de la zona del equipo donde corre el backend (UTC en
      Docker, hora de Colombia en un equipo local).
"""
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

ZONA_NEGOCIO = ZoneInfo("America/Bogota")


def ahora_utc() -> datetime:
    """Instante actual en UTC, sin zona, listo para guardar en MySQL."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def ahora_negocio() -> datetime:
    """Instante actual en hora de Colombia (con zona)."""
    return datetime.now(ZONA_NEGOCIO)


def hoy_negocio() -> date:
    """Día comercial actual en America/Bogota."""
    return ahora_negocio().date()


def fecha_negocio(instante_utc: datetime) -> date:
    """Día comercial (Bogotá) de un instante guardado en UTC sin zona."""
    return a_hora_negocio(instante_utc).date()


def a_hora_negocio(instante_utc: datetime) -> datetime:
    """Convierte un instante UTC sin zona a hora de Colombia (con zona)."""
    if instante_utc.tzinfo is None:
        instante_utc = instante_utc.replace(tzinfo=timezone.utc)
    return instante_utc.astimezone(ZONA_NEGOCIO)


def rango_utc_de_dias_negocio(desde: date, hasta: date) -> tuple[datetime, datetime]:
    """
    Rango [inicio, fin) en UTC sin zona que cubre los días comerciales
    desde..hasta (ambos incluidos) en hora de Colombia.
    Usar en consultas como: columna >= inicio AND columna < fin.
    """
    inicio_local = datetime.combine(desde, time.min, tzinfo=ZONA_NEGOCIO)
    fin_local = datetime.combine(hasta + timedelta(days=1), time.min, tzinfo=ZONA_NEGOCIO)

    inicio = inicio_local.astimezone(timezone.utc).replace(tzinfo=None)
    fin = fin_local.astimezone(timezone.utc).replace(tzinfo=None)

    return inicio, fin
