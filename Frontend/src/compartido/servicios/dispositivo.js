import { esTauri } from "@/compartido/utilidades/plataforma";

/**
 * Identificación de la instalación (PLAN_OFFLINE.md, sección 2.5).
 *
 * - Identificador: UUID generado la primera vez y guardado en localStorage (`id_dispositivo`).
 *   No se borra al cerrar sesión, al expirar el token, al borrar la caché ni al cambiar de
 *   servidor; solo desaparece si se desinstala la app o se borran sus datos (instalación nueva).
 *   En la web hay uno por navegador.
 * - Es informativo: el backend nunca lo usa para autorizar.
 * - No es un token de notificaciones push (esos irán aparte).
 */

const CLAVE = "id_dispositivo";
const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let enMemoria = null;

function generarUuid() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    // Respaldo para WebViews antiguas sin randomUUID (UUID v4 con getRandomValues).
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Identificador de esta instalación; lo crea la primera vez. */
export function obtenerIdDispositivo() {
    if (enMemoria) return enMemoria;
    let identificador = null;
    try {
        identificador = localStorage.getItem(CLAVE);
    } catch {
        // Sin almacenamiento: se usa uno solo para esta visita.
    }
    if (!identificador || !PATRON_UUID.test(identificador)) {
        identificador = generarUuid();
        try {
            localStorage.setItem(CLAVE, identificador);
        } catch {
            // Igual que arriba.
        }
    }
    enMemoria = identificador;
    return identificador;
}

/** windows | linux | android | web | otra */
export function obtenerPlataforma() {
    if (!esTauri()) return "web";
    const agente = (typeof navigator !== "undefined" && navigator.userAgent) || "";
    if (/android/i.test(agente)) return "android";
    if (/windows/i.test(agente)) return "windows";
    if (/linux/i.test(agente)) return "linux";
    return "otra";
}

export function obtenerVersionApp() {
    return import.meta.env.VITE_VERSION_APP || "";
}

/** Cabeceras que identifican el dispositivo en todas las peticiones al backend. */
export function cabecerasDispositivo() {
    const cabeceras = {
        "X-Id-Dispositivo": obtenerIdDispositivo(),
        "X-Plataforma": obtenerPlataforma(),
    };
    const version = obtenerVersionApp();
    if (version) cabeceras["X-Version-App"] = version;
    return cabeceras;
}
