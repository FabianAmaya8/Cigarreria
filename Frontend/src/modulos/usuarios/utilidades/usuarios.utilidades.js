/** Roles del sistema (REGLAS.md §4). */
export const ROLES = {
    1: "Administrador",
    2: "Vendedor",
    3: "Cliente",
};

export const nombreRol = (rol) => ROLES[rol] || "Sin rol";

// Mismo patrón que el backend: letras, números, punto, guion y guion bajo (3 a 50), sin "@".
export const PATRON_USUARIO = /^[A-Za-z0-9._-]{3,50}$/;
export const PATRON_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
