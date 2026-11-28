/* Normaliza nombres para comparar duplicados (sin tildes, mayúsculas ni espacios extra) */
export const normalizar = (texto = "") =>
    String(texto)
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");
