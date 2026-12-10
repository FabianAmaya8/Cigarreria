import { esTauri } from "@/compartido/utilidades/plataforma";

/**
 * URL base del backend.
 *
 * - Web / PWA: siempre la compilada (`VITE_URL_BACKEND`); no cambia nada respecto a antes.
 * - App instalada (Tauri): la que el usuario guardó en "Configurar servidor" y, si no hay,
 *   la compilada. Así un cambio de IP o dominio del servidor no obliga a reinstalar.
 */
const URL_COMPILADA = import.meta.env.VITE_URL_BACKEND || "";
const CLAVE_URL_BACKEND = "url_backend";

/** Endpoint protegido que solo responde 401/403 sin token: confirma que es el backend de la Cigarrería. */
const ENDPOINT_PRUEBA = "/api/perfil/";
const ESPERA_PRUEBA_MS = 8000;

function leerGuardada() {
    try {
        return localStorage.getItem(CLAVE_URL_BACKEND) || "";
    } catch {
        return "";
    }
}

/**
 * Valida y normaliza una URL escrita por el usuario: exige http(s), quita espacios,
 * barras finales, parámetros y fragmento.
 * @param {string} texto
 * @returns {string}
 * @throws {Error} con un mensaje listo para mostrar.
 */
export function normalizarUrlBackend(texto) {
    const limpio = String(texto ?? "").trim();
    if (!limpio) throw new Error("Escribe la dirección del servidor.");

    let url;
    try {
        url = new URL(limpio);
    } catch {
        throw new Error("La dirección no es válida. Ejemplo: https://servidor.ejemplo.ts.net");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error("La dirección debe empezar por http:// o https://");
    }
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

/** URL incluida al compilar (sin barra final); cadena vacía si no hay. */
export function obtenerUrlCompilada() {
    return URL_COMPILADA.trim().replace(/\/+$/, "");
}

/** true si la app instalada usa una URL guardada por el usuario en lugar de la compilada. */
export function usaUrlPersonalizada() {
    return esTauri() && Boolean(leerGuardada());
}

/** URL efectiva del backend (sin barra final); cadena vacía si no hay ninguna configurada. */
export function obtenerUrlBackend() {
    const guardada = esTauri() ? leerGuardada() : "";
    return (guardada || obtenerUrlCompilada()).replace(/\/+$/, "");
}

/** Guarda la URL del servidor (solo tiene efecto en la app instalada). Devuelve la URL normalizada. */
export function guardarUrlBackend(texto) {
    const url = normalizarUrlBackend(texto);
    localStorage.setItem(CLAVE_URL_BACKEND, url);
    return url;
}

/** Vuelve a la URL compilada. */
export function restablecerUrlBackend() {
    try {
        localStorage.removeItem(CLAVE_URL_BACKEND);
    } catch {
        // Sin almacenamiento local no hay nada que borrar.
    }
}

/**
 * Comprueba si en `texto` responde el backend de la Cigarrería.
 * @param {string} texto
 * @returns {Promise<{ ok: boolean, mensaje: string }>}
 */
export async function probarConexion(texto) {
    let base;
    try {
        base = normalizarUrlBackend(texto);
    } catch (error) {
        return { ok: false, mensaje: error.message };
    }

    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), ESPERA_PRUEBA_MS);
    try {
        const respuesta = await fetch(`${base}${ENDPOINT_PRUEBA}`, { signal: controlador.signal });
        // FastAPI responde JSON; un servidor web cualquiera (p. ej. el nginx del frontend) devuelve HTML.
        const esJson = (respuesta.headers.get("content-type") || "").includes("application/json");
        if (esJson && [200, 401, 403].includes(respuesta.status)) {
            return { ok: true, mensaje: "Conexión correcta con el servidor." };
        }
        if (!esJson || respuesta.status === 404) {
            return { ok: false, mensaje: "El servidor respondió, pero no parece ser el de la Cigarrería. Revisa la dirección y el puerto." };
        }
        return { ok: false, mensaje: `El servidor respondió con un error (${respuesta.status}).` };
    } catch (error) {
        if (error?.name === "AbortError") {
            return { ok: false, mensaje: "El servidor no respondió a tiempo. ¿Estás conectado a Tailscale?" };
        }
        return { ok: false, mensaje: "No se pudo conectar. Revisa la dirección y que el equipo esté conectado a Tailscale." };
    } finally {
        clearTimeout(temporizador);
    }
}

/**
 * Devuelve la URL completa para el endpoint dado.
 * @param {string} endpoint — p.ej. 'api/ubicacion/paises'
 * @returns {Promise<string>}
 * @throws {Error} si no hay ningún servidor configurado.
 */
export async function urlBase(endpoint) {
    const base = obtenerUrlBackend();
    if (!base) throw new Error("No hay un servidor configurado. Configúralo antes de continuar.");
    // Evita la doble "/" si el endpoint ya la incluye.
    const slash = endpoint.startsWith("/") ? "" : "/";
    return `${base}${slash}${endpoint}`;
}
