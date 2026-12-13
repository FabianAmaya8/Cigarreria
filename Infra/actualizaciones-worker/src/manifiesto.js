// Lectura y validación de `actualizacion.json`, el manifiesto que cada Release publicado incluye
// (lo genera .github/scripts/generar-actualizacion.mjs).

import { POLITICAS, compararVersiones, esVersion } from './version.js';

/** Plataformas que se atienden: arquitecturas e instaladores permitidos, y el instalador por defecto. */
export const PLATAFORMAS = {
    windows: { arquitecturas: ['x86_64'], instaladores: ['nsis', 'msi'], porDefecto: 'nsis' },
    linux: { arquitecturas: ['x86_64'], instaladores: ['appimage', 'deb', 'rpm'], porDefecto: 'appimage' },
    android: { arquitecturas: ['aarch64'], instaladores: ['apk'], porDefecto: 'apk' },
};

/** Las de escritorio se instalan con tauri-plugin-updater, que exige la firma de cada instalador. */
export const PLATAFORMAS_CON_FIRMA = ['windows', 'linux'];

const DURACION_CACHE_MS = 5 * 60 * 1000;
const DURACION_CACHE_SIN_RELEASE_MS = 60 * 1000;
const DURACION_CACHE_ERROR_MS = 30 * 1000;
const TIEMPO_MAXIMO_GITHUB_MS = 8000;
const TAMANO_MAXIMO_BYTES = 256 * 1024;
const PATRON_REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const PATRON_SHA256 = /^[0-9a-f]{64}$/;
const PATRON_FIRMA = /^[A-Za-z0-9+/=]{20,4096}$/;

export class ErrorManifiesto extends Error {}

export function repoValido(repo) {
    return typeof repo === 'string' && PATRON_REPO.test(repo);
}

const ORIGEN_GITHUB = 'https://github.com';
const PATRON_ORIGEN_LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/**
 * Origen de los Releases: siempre https://github.com en producción. ORIGEN_RELEASES solo existe para
 * probar en local (`wrangler dev --var ORIGEN_RELEASES:http://127.0.0.1:8790`) y solo admite
 * localhost, así que ni mal configurada puede mandar las apps a otro sitio de internet.
 */
export function origenReleases(env) {
    const valor = (env.ORIGEN_RELEASES ?? '').trim();
    if (!valor || valor === ORIGEN_GITHUB) return ORIGEN_GITHUB;
    if (PATRON_ORIGEN_LOCAL.test(valor)) return valor;
    console.error(`ORIGEN_RELEASES inválido, se usa GitHub: "${valor}"`);
    return ORIGEN_GITHUB;
}

export function urlManifiesto(repo, origen = ORIGEN_GITHUB) {
    // `releases/latest` solo apunta al último Release PUBLICADO: ignora borradores y prereleases.
    return `${origen}/${repo}/releases/latest/download/actualizacion.json`;
}

/**
 * Comprueba la estructura del manifiesto. Las URL de descarga deben pertenecer a los Releases del
 * propio repositorio y de esa misma versión, para que un manifiesto alterado no pueda mandar a las
 * apps a otro sitio. Devuelve una copia normalizada o lanza ErrorManifiesto.
 */
export function validarManifiesto(datos, repo, origen = ORIGEN_GITHUB) {
    const fallar = (motivo) => {
        throw new ErrorManifiesto(`actualizacion.json inválido: ${motivo}`);
    };
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) fallar('no es un objeto');
    if (datos.esquema !== 1) fallar(`esquema desconocido (${datos.esquema})`);
    if (!esVersion(datos.version)) fallar(`versión "${datos.version}"`);
    if (!POLITICAS.includes(datos.politica)) fallar(`política "${datos.politica}"`);

    const versionMinima = datos.version_minima ?? null;
    if (versionMinima !== null) {
        if (!esVersion(versionMinima)) fallar(`version_minima "${versionMinima}"`);
        if (compararVersiones(versionMinima, datos.version) > 0) fallar('version_minima es mayor que version');
    }
    if (typeof datos.notas !== 'string' || datos.notas.length > 10000) fallar('notas');
    if (typeof datos.fecha !== 'string' || Number.isNaN(Date.parse(datos.fecha))) fallar('fecha');
    if (!datos.plataformas || typeof datos.plataformas !== 'object') fallar('plataformas');

    const prefijoUrl = `${origen}/${repo}/releases/download/v${datos.version}/`;
    const plataformas = {};
    for (const [clave, entrada] of Object.entries(datos.plataformas)) {
        const [plataforma, arquitectura, instalador, ...resto] = clave.split('-');
        const reglas = PLATAFORMAS[plataforma];
        if (
            resto.length ||
            !reglas ||
            !reglas.arquitecturas.includes(arquitectura) ||
            !reglas.instaladores.includes(instalador)
        ) {
            fallar(`plataforma desconocida "${clave}"`);
        }
        if (!entrada || typeof entrada.url !== 'string' || !entrada.url.startsWith(prefijoUrl)) {
            fallar(`URL de ${clave} fuera de ${prefijoUrl}`);
        }
        const nombreArchivo = entrada.url.slice(prefijoUrl.length);
        if (!nombreArchivo || nombreArchivo.includes('/')) fallar(`URL de ${clave}`);
        if (entrada.sha256 !== undefined && !PATRON_SHA256.test(entrada.sha256)) fallar(`sha256 de ${clave}`);
        if (PLATAFORMAS_CON_FIRMA.includes(plataforma)) {
            if (typeof entrada.signature !== 'string' || !PATRON_FIRMA.test(entrada.signature)) {
                fallar(`firma de ${clave}`);
            }
        }
        plataformas[clave] = {
            url: entrada.url,
            ...(entrada.signature ? { signature: entrada.signature } : {}),
            ...(entrada.sha256 ? { sha256: entrada.sha256 } : {}),
        };
    }

    return {
        esquema: 1,
        version: datos.version,
        politica: datos.politica,
        version_minima: versionMinima,
        notas: datos.notas,
        fecha: new Date(datos.fecha).toISOString(),
        plataformas,
    };
}

// Caché en memoria del isolate (dura mientras Cloudflare lo mantenga vivo) + Cache API de la zona.
let enMemoria = null;

/** Solo para las pruebas. */
export function vaciarCacheEnMemoria() {
    enMemoria = null;
}

function claveCache(repo, origen) {
    const sufijo = origen === ORIGEN_GITHUB ? '' : `?origen=${encodeURIComponent(origen)}`;
    return new Request(`https://cache.cigarreria-actualizaciones.invalid/manifiesto/${repo}${sufijo}`);
}

async function leerDeCacheApi(repo, origen) {
    try {
        const respuesta = await caches.default.match(claveCache(repo, origen));
        return respuesta ? await respuesta.json() : undefined;
    } catch {
        return undefined; // la Cache API es una optimización: si no está disponible se ignora
    }
}

async function guardarEnCacheApi(repo, origen, valor) {
    try {
        const respuesta = new Response(JSON.stringify(valor), {
            headers: {
                'Content-Type': 'application/json',
                'Cache-Control': `max-age=${DURACION_CACHE_MS / 1000}`,
            },
        });
        await caches.default.put(claveCache(repo, origen), respuesta);
    } catch {
        // Sin Cache API se sigue usando la caché en memoria.
    }
}

async function descargarManifiesto(repo, origen) {
    const respuesta = await fetch(urlManifiesto(repo, origen), {
        redirect: 'follow',
        headers: { 'User-Agent': 'cigarreria-actualizaciones', Accept: 'application/json, */*' },
        signal: AbortSignal.timeout(TIEMPO_MAXIMO_GITHUB_MS),
    });
    if (respuesta.status === 404) return { manifiesto: null, sinRelease: true };
    if (!respuesta.ok) throw new ErrorManifiesto(`GitHub respondió ${respuesta.status}`);
    const texto = await respuesta.text();
    if (texto.length > TAMANO_MAXIMO_BYTES) throw new ErrorManifiesto('actualizacion.json demasiado grande');
    let datos;
    try {
        datos = JSON.parse(texto);
    } catch {
        throw new ErrorManifiesto('actualizacion.json no es JSON');
    }
    return { manifiesto: validarManifiesto(datos, repo, origen), sinRelease: false };
}

/**
 * Devuelve el manifiesto validado del último Release publicado, o null si todavía no hay ninguno o
 * GitHub no responde. Nunca lanza: si algo falla, las apps simplemente no ven actualizaciones.
 */
export async function obtenerManifiesto(env, ctx, ahora = Date.now()) {
    const repo = env.GITHUB_REPO;
    if (!repoValido(repo)) {
        console.error(`GITHUB_REPO inválido: "${repo}"`);
        return null;
    }
    const origen = origenReleases(env);
    const clave = `${origen}/${repo}`;
    if (enMemoria && enMemoria.clave === clave && enMemoria.expira > ahora) return enMemoria.manifiesto;

    const guardado = await leerDeCacheApi(repo, origen);
    if (guardado !== undefined) {
        enMemoria = { clave, manifiesto: guardado.manifiesto, expira: ahora + DURACION_CACHE_SIN_RELEASE_MS };
        return guardado.manifiesto;
    }

    try {
        const { manifiesto, sinRelease } = await descargarManifiesto(repo, origen);
        const duracion = sinRelease ? DURACION_CACHE_SIN_RELEASE_MS : DURACION_CACHE_MS;
        enMemoria = { clave, manifiesto, expira: ahora + duracion };
        if (!sinRelease) ctx?.waitUntil?.(guardarEnCacheApi(repo, origen, { manifiesto }));
        return manifiesto;
    } catch (error) {
        console.error(`No se pudo leer el manifiesto: ${error.message}`);
        enMemoria = { clave, manifiesto: null, expira: ahora + DURACION_CACHE_ERROR_MS };
        return null;
    }
}
