import { marcaTiempo } from "@/compartido/utilidades/fechas";

/** Estados de una deuda: texto y tipo de etiqueta. */
export const ESTADOS_DEUDA = {
    pendiente: { texto: "Pendiente", tipo: "peligro", icono: "bx bx-time-five" },
    parcial: { texto: "Abonada", tipo: "aviso", icono: "bx bx-adjust" },
    pagada: { texto: "Pagada", tipo: "exito", icono: "bx bx-check-circle" },
};

export const estadoDeuda = (estado) => ESTADOS_DEUDA[estado] || { texto: estado, tipo: "neutro", icono: "bx bx-circle" };

/** Lo abonado de una deuda: total original − saldo pendiente. */
export const abonado = (deuda) => Math.max(0, Number(deuda?.total || 0) - Number(deuda?.saldo || 0));

/** Porcentaje pagado (0–100). */
export function porcentajePagado(deuda) {
    const total = Number(deuda?.total || 0);
    if (total <= 0) return 0;
    return Math.min(100, Math.round((abonado(deuda) / total) * 100));
}

/** Iniciales del nombre para el avatar. */
export function iniciales(nombre = "") {
    const partes = nombre.trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return "?";
    return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

/** Días transcurridos desde la fecha de la deuda. */
export function diasDesde(fecha, ahora = Date.now()) {
    // Las fechas del backend vienen en UTC sin zona: marcaTiempo las interpreta bien.
    const marca = marcaTiempo(fecha);
    if (!marca) return null;
    return Math.max(0, Math.floor((ahora - marca) / 86400000));
}

export function textoAntiguedad(fecha) {
    const dias = diasDesde(fecha);
    if (dias === null) return "";
    if (dias === 0) return "Hoy";
    if (dias === 1) return "Hace 1 día";
    return `Hace ${dias} días`;
}

/** Clave única también fuera de HTTPS (crypto.randomUUID solo existe en contextos seguros). */
export function claveOperacion() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
