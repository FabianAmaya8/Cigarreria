import { esTauri } from "@/compartido/utilidades/plataforma";

/**
 * Actualizaciones de la app instalada (PLAN_TAURI.md, Fase 7). La web/PWA no las usa.
 *
 * - Escritorio: tauri-plugin-updater consulta el Worker (endpoint y clave pública en
 *   tauri.conf.json), descarga, verifica la firma e instala.
 * - Android: el updater no existe en móvil; se consulta el mismo Worker y se abre la descarga del
 *   APK en el navegador (Android pide confirmar la instalación).
 *
 * El Worker añade `politica` (efectiva para la versión instalada) y `version_minima`.
 */

const URL_PRODUCCION = "https://cigarreria-actualizaciones.cigarreriajj.workers.dev";

// VITE_URL_ACTUALIZACIONES solo sirve para probar con un Worker local en la app de Android.
// En escritorio el endpoint sale de tauri.conf.json.
export const URL_ACTUALIZACIONES = (import.meta.env.VITE_URL_ACTUALIZACIONES || URL_PRODUCCION).replace(/\/+$/, "");

/** Página de descargas, para cuando la instalación automática falla. */
export const URL_DESCARGAS = "https://github.com/FabianAmaya8/Cigarreria/releases/latest";

export const POLITICAS = ["opcional", "recomendada", "obligatoria"];

const TIEMPO_MAXIMO_MS = 30_000;

export function esAndroid() {
    return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

/** Política conocida; si el servidor manda otra cosa se trata como recomendada. */
export function normalizarPolitica(politica) {
    return POLITICAS.includes(politica) ? politica : "recomendada";
}

export async function obtenerVersionInstalada() {
    if (!esTauri()) return null;
    const { getVersion } = await import("@tauri-apps/api/app");
    return getVersion();
}

export async function abrirEnNavegador(url) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
}

/** Mensajes en español para los errores conocidos del updater (vienen en inglés). */
export function describirErrorInstalacion(error) {
    const mensaje = error?.message || String(error ?? "");
    if (/signature|minisign|signed version/i.test(mensaje)) {
        return "la firma del instalador no es válida, así que se descartó por seguridad";
    }
    if (/sending request|connect|timed out|timeout|network|dns/i.test(mensaje)) {
        return "no se pudo descargar (revisa la conexión a internet)";
    }
    if (/permission|denied|access/i.test(mensaje)) return "el sistema no dio permiso para instalar";
    return mensaje || "error desconocido";
}

async function buscarEnEscritorio() {
    const { check } = await import("@tauri-apps/plugin-updater");
    const actualizacion = await check({ timeout: TIEMPO_MAXIMO_MS });
    if (!actualizacion) return null;
    const datos = actualizacion.rawJson ?? {};

    return {
        tipo: "escritorio",
        version: actualizacion.version,
        versionActual: actualizacion.currentVersion,
        notas: actualizacion.body ?? "",
        fecha: actualizacion.date ?? null,
        politica: normalizarPolitica(datos.politica),
        versionMinima: datos.version_minima ?? null,
        /** Descarga, verifica la firma, instala y reinicia. En Windows el instalador cierra la app. */
        async instalar(alProgreso) {
            let total = 0;
            let descargado = 0;
            try {
                await actualizacion.downloadAndInstall((evento) => {
                    if (evento.event === "Started") {
                        total = evento.data.contentLength ?? 0;
                    } else if (evento.event === "Progress") {
                        descargado += evento.data.chunkLength;
                    }
                    alProgreso?.({ descargado, total, terminado: evento.event === "Finished" });
                });
            } catch (error) {
                throw new Error(describirErrorInstalacion(error), { cause: error });
            }
            const { relaunch } = await import("@tauri-apps/plugin-process");
            await relaunch();
        },
    };
}

async function buscarEnAndroid() {
    const versionActual = await obtenerVersionInstalada();
    const respuesta = await fetch(`${URL_ACTUALIZACIONES}/v1/android/aarch64/${encodeURIComponent(versionActual)}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    });
    if (respuesta.status === 204) return null;
    if (!respuesta.ok) throw new Error(`El servidor de actualizaciones respondió ${respuesta.status}`);
    const datos = await respuesta.json();
    if (typeof datos?.version !== "string" || typeof datos?.url !== "string") {
        throw new Error("Respuesta inválida del servidor de actualizaciones");
    }

    return {
        tipo: "android",
        version: datos.version,
        versionActual,
        notas: datos.notes ?? "",
        fecha: datos.pub_date ?? null,
        politica: normalizarPolitica(datos.politica),
        versionMinima: datos.version_minima ?? null,
        /** Abre la descarga del APK; Android muestra su propio instalador. */
        async instalar() {
            await abrirEnNavegador(datos.url);
        },
    };
}

/**
 * Consulta si hay una versión nueva. Devuelve null si la app está al día o no corre en Tauri.
 * Lanza un error si no hay conexión con el servidor de actualizaciones.
 */
export async function buscarActualizacion() {
    if (!esTauri()) return null;
    return esAndroid() ? buscarEnAndroid() : buscarEnEscritorio();
}
