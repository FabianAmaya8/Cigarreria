// Servidor de actualizaciones de Cigarrería JJ (Cloudflare Worker). Ver LEEME.md.
//
//   GET /v1/{plataforma}/{arch}/{version_actual}[?instalador=nsis|msi|appimage|deb|rpm|apk]
//       204 si no hay nada nuevo; si no, JSON en el formato de tauri-plugin-updater
//       (version, notes, pub_date, url, signature) más `politica` y `version_minima`.
//   GET /        página de descarga para la primera instalación.
//   GET /salud   comprobación de que el Worker responde.

import { PLATAFORMAS, PLATAFORMAS_CON_FIRMA, obtenerManifiesto, repoValido } from './manifiesto.js';
import { paginaDescarga } from './pagina.js';
import { compararVersiones, esVersion, politicaEfectiva } from './version.js';

const CABECERAS_CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Max-Age': '86400',
};

const CABECERAS_SEGURIDAD = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
};

function responder(cuerpo, estado, cabeceras = {}) {
    return new Response(cuerpo, {
        status: estado,
        headers: { ...CABECERAS_CORS, ...CABECERAS_SEGURIDAD, ...cabeceras },
    });
}

function json(datos, estado = 200) {
    return responder(JSON.stringify(datos), estado, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
    });
}

function sinActualizacion() {
    return responder(null, 204, { 'Cache-Control': 'no-store' });
}

function error(estado, mensaje) {
    return json({ error: mensaje }, estado);
}

/** Valor del interruptor global, o null si está vacío o mal escrito (se registra y se ignora). */
function versionMinimaGlobal(env) {
    const valor = (env.VERSION_MINIMA_GLOBAL ?? '').trim();
    if (!valor) return null;
    if (!esVersion(valor)) {
        console.error(`VERSION_MINIMA_GLOBAL inválida, se ignora: "${valor}"`);
        return null;
    }
    return valor;
}

async function consultarActualizacion(partes, url, env, ctx) {
    const [plataforma, arquitectura, versionActual] = partes;
    const reglas = PLATAFORMAS[plataforma];
    if (!reglas) return error(400, 'Plataforma no soportada');
    if (!reglas.arquitecturas.includes(arquitectura)) return error(400, 'Arquitectura no soportada');
    if (!esVersion(versionActual)) return error(400, 'Versión inválida');

    // El updater envía `unknown` cuando no sabe con qué instalador se instaló la app.
    let instalador = url.searchParams.get('instalador') || reglas.porDefecto;
    if (instalador === 'unknown') instalador = reglas.porDefecto;
    if (!reglas.instaladores.includes(instalador)) return error(400, 'Instalador no soportado');

    const manifiesto = await obtenerManifiesto(env, ctx);
    if (!manifiesto || compararVersiones(versionActual, manifiesto.version) >= 0) return sinActualizacion();

    const entrada = manifiesto.plataformas[`${plataforma}-${arquitectura}-${instalador}`];
    if (!entrada) return sinActualizacion();
    if (PLATAFORMAS_CON_FIRMA.includes(plataforma) && !entrada.signature) return sinActualizacion();

    return json({
        version: manifiesto.version,
        notes: manifiesto.notas,
        pub_date: manifiesto.fecha,
        url: entrada.url,
        ...(entrada.signature ? { signature: entrada.signature } : {}),
        ...(entrada.sha256 ? { sha256: entrada.sha256 } : {}),
        politica: politicaEfectiva(manifiesto, versionActual, versionMinimaGlobal(env)),
        politica_publicada: manifiesto.politica,
        version_minima: manifiesto.version_minima,
    });
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);

        if (request.method === 'OPTIONS') return responder(null, 204);
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            return responder(null, 405, { Allow: 'GET, HEAD, OPTIONS' });
        }

        const partes = url.pathname.split('/').filter(Boolean);
        let respuesta;
        try {
            // Un %XX mal formado lanza URIError y termina en la respuesta de error de abajo.
            partes.forEach((parte, i) => (partes[i] = decodeURIComponent(parte)));
            if (partes.length === 0) {
                const repo = repoValido(env.GITHUB_REPO) ? env.GITHUB_REPO : null;
                const manifiesto = repo ? await obtenerManifiesto(env, ctx) : null;
                respuesta = responder(paginaDescarga(manifiesto, repo ?? 'FabianAmaya8/Cigarreria'), 200, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Cache-Control': 'public, max-age=300',
                    'Content-Security-Policy':
                        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
                });
            } else if (partes.length === 1 && partes[0] === 'salud') {
                respuesta = json({ estado: 'ok' });
            } else if (partes.length === 4 && partes[0] === 'v1') {
                respuesta = await consultarActualizacion(partes.slice(1), url, env, ctx);
            } else {
                respuesta = error(404, 'Ruta no encontrada');
            }
        } catch (e) {
            if (e instanceof URIError) return error(400, 'Ruta mal codificada');
            // Ante un fallo inesperado las apps siguen funcionando: simplemente no ven actualizaciones.
            console.error(`Error inesperado: ${e?.stack ?? e}`);
            respuesta = partes[0] === 'v1' ? sinActualizacion() : error(500, 'Error interno');
        }

        if (request.method === 'HEAD') {
            return new Response(null, { status: respuesta.status, headers: respuesta.headers });
        }
        return respuesta;
    },
};
