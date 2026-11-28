"""
Compatibilidad: usa la MISMA implementación de hash que core/security.py
(passlib + bcrypt), para tener un único punto de verdad.
"""
from app.core.security import get_password_hash as hash_password
from app.core.security import verify_password

__all__ = ["hash_password", "verify_password"]
