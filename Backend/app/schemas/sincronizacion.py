from typing import Dict

from pydantic import BaseModel


class EstadoSincronizacionResponse(BaseModel):
    # Identifica la vida actual de los contadores; si cambia, hay que refrescar todo.
    epoca: str
    # Versión de cada dominio visible para el usuario (0 = sin cambios en esta época).
    versiones: Dict[str, int]
