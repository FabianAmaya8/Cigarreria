/**
 * Fechas del negocio (decisión G6): todo se muestra en hora de Colombia.
 *
 * El backend guarda y devuelve las fechas con hora en UTC, sin zona
 * ("2026-11-28T20:15:00"). `new Date()` las tomaría como hora local del
 * navegador, así que aquí se interpretan siempre como UTC.
 * Las fechas sin hora ("2026-11-28") son días del negocio y no se convierten.
 */
export const ZONA_NEGOCIO = "America/Bogota";

const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const TIENE_ZONA = /(Z|[+-]\d{2}:?\d{2})$/i;

const formatoDia = new Intl.DateTimeFormat("es-CO", {
    timeZone: ZONA_NEGOCIO,
    day: "2-digit",
    month: "short",
    year: "numeric",
});

const formatoDiaHora = new Intl.DateTimeFormat("es-CO", {
    timeZone: ZONA_NEGOCIO,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
});

const formatoSoloHora = new Intl.DateTimeFormat("es-CO", {
    timeZone: ZONA_NEGOCIO,
    hour: "numeric",
    minute: "2-digit",
});

// "en-CA" produce AAAA-MM-DD, el formato de <input type="date"> y del backend.
const formatoISO = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_NEGOCIO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

/**
 * Convierte un valor del backend (o un Date / número) en Date.
 * Devuelve null si no es una fecha válida.
 */
export function aFecha(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;

    let fecha;
    if (typeof valor === "number") {
        fecha = new Date(valor);
    } else {
        const texto = String(valor).trim();
        if (SOLO_FECHA.test(texto)) {
            // Día del negocio: mediodía UTC cae en el mismo día en Bogotá.
            fecha = new Date(`${texto}T12:00:00Z`);
        } else {
            const normalizado = texto.replace(" ", "T");
            fecha = new Date(TIENE_ZONA.test(normalizado) ? normalizado : `${normalizado}Z`);
        }
    }
    return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/** "28 nov 2026" */
export function formatoFecha(valor, vacio = "—") {
    const fecha = aFecha(valor);
    return fecha ? formatoDia.format(fecha) : vacio;
}

/** "28 nov 2026, 3:15 p. m." */
export function formatoFechaHora(valor, vacio = "—") {
    const fecha = aFecha(valor);
    if (!fecha) return vacio;
    // Un día sin hora no se muestra como medianoche.
    if (typeof valor === "string" && SOLO_FECHA.test(valor.trim())) return formatoDia.format(fecha);
    return formatoDiaHora.format(fecha);
}

/** "3:15 p. m." */
export function formatoHora(valor, vacio = "—") {
    const fecha = aFecha(valor);
    return fecha ? formatoSoloHora.format(fecha) : vacio;
}

/**
 * Día elegido en un calendario (p. ej. la fecha de entrega de una compra) que el
 * backend guarda como fecha con hora a medianoche: se usa el día tal cual, sin
 * convertir de zona, para que no aparezca el día anterior.
 */
export function diaCalendarioISO(valor) {
    if (!valor) return "";
    const texto = String(valor).trim().slice(0, 10);
    return SOLO_FECHA.test(texto) ? texto : "";
}

/** "30 nov 2026" para un día de calendario (ver `diaCalendarioISO`). */
export function formatoDiaCalendario(valor, vacio = "—") {
    const dia = diaCalendarioISO(valor);
    return dia ? formatoFecha(dia, vacio) : vacio;
}

/** Día del negocio (Bogotá) de una fecha, como "AAAA-MM-DD". */
export function fechaNegocioISO(valor = new Date()) {
    const fecha = aFecha(valor);
    return fecha ? formatoISO.format(fecha) : "";
}

/** Hoy en Bogotá, como "AAAA-MM-DD". */
export function hoyNegocioISO() {
    return formatoISO.format(new Date());
}

/** Milisegundos de una fecha del backend, para ordenar (0 si no es válida). */
export function marcaTiempo(valor) {
    return aFecha(valor)?.getTime() ?? 0;
}
