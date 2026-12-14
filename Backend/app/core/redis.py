from redis import Redis
import os

# Conexión común (síncrona y asíncrona) leída del entorno.
CONFIGURACION_REDIS = {
    "host": os.getenv("REDIS_HOST", "localhost"),
    "port": int(os.getenv("REDIS_PORT", "6379")),
    "db": int(os.getenv("REDIS_DB", "0")),
    "password": os.getenv("REDIS_PASSWORD") or None,
    "decode_responses": True,
}

redis_pos = Redis(**CONFIGURACION_REDIS)


def crear_redis_async():
    """
    Cliente asíncrono propio para un flujo de larga duración (SSE de
    sincronización). Se crea por conexión y se cierra al terminar.
    """
    from redis.asyncio import Redis as RedisAsync

    return RedisAsync(**CONFIGURACION_REDIS)
