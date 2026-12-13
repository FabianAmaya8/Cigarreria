import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.js';
import { ErrorManifiesto, validarManifiesto, vaciarCacheEnMemoria } from '../src/manifiesto.js';
import { compararVersiones, politicaEfectiva } from '../src/version.js';

const REPO = 'FabianAmaya8/Cigarreria';
const BASE = `https://github.com/${REPO}/releases/download/v1.2.0`;
const FIRMA = 'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkK';
const SHA = 'a'.repeat(64);

function manifiesto(cambios = {}) {
    return {
        esquema: 1,
        version: '1.2.0',
        politica: 'recomendada',
        version_minima: '1.0.0',
        notas: 'Mejoras en el POS',
        fecha: '2026-12-20T15:00:00Z',
        plataformas: {
            'windows-x86_64-nsis': { url: `${BASE}/Cigarreria-JJ_1.2.0_x64-setup.exe`, signature: FIRMA, sha256: SHA },
            'windows-x86_64-msi': { url: `${BASE}/Cigarreria-JJ_1.2.0_x64_es-ES.msi`, signature: FIRMA, sha256: SHA },
            'linux-x86_64-appimage': { url: `${BASE}/Cigarreria-JJ_1.2.0_amd64.AppImage`, signature: FIRMA, sha256: SHA },
            'linux-x86_64-deb': { url: `${BASE}/Cigarreria-JJ_1.2.0_amd64.deb`, signature: FIRMA, sha256: SHA },
            'android-aarch64-apk': { url: `${BASE}/Cigarreria-JJ_1.2.0_arm64.apk`, sha256: SHA },
        },
        ...cambios,
    };
}

let simulador;

function githubResponde(cuerpo, estado = 200) {
    simulador = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
        typeof cuerpo === 'function'
            ? cuerpo()
            : new Response(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo), { status: estado }),
    );
}

async function pedir(ruta, { metodo = 'GET', variables = {} } = {}) {
    const ctx = createExecutionContext();
    const respuesta = await worker.fetch(
        new Request(`https://cigarreria-actualizaciones.ejemplo.workers.dev${ruta}`, { method: metodo }),
        { ...env, ...variables },
        ctx,
    );
    await waitOnExecutionContext(ctx);
    return respuesta;
}

beforeEach(async () => {
    vaciarCacheEnMemoria();
    await caches.default.delete(new Request(`https://cache.cigarreria-actualizaciones.invalid/manifiesto/${REPO}`));
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('versiones y política', () => {
    it('compara mayor, menor y parche como números', () => {
        expect(compararVersiones('1.10.0', '1.9.9')).toBeGreaterThan(0);
        expect(compararVersiones('1.0.0', '1.0.0')).toBe(0);
        expect(compararVersiones('0.9.12', '1.0.0')).toBeLessThan(0);
        expect(() => compararVersiones('1.0', '1.0.0')).toThrow();
    });

    it('calcula la política efectiva', () => {
        const m = { politica: 'opcional', version_minima: '1.1.0' };
        expect(politicaEfectiva(m, '1.1.0', null)).toBe('opcional');
        expect(politicaEfectiva(m, '1.0.9', null)).toBe('obligatoria');
        expect(politicaEfectiva({ ...m, version_minima: null }, '1.0.0', '1.0.1')).toBe('obligatoria');
        expect(politicaEfectiva({ ...m, version_minima: null }, '1.0.1', '1.0.1')).toBe('opcional');
        expect(politicaEfectiva({ politica: 'obligatoria', version_minima: null }, '1.1.5', null)).toBe('obligatoria');
    });
});

describe('validación del manifiesto', () => {
    it('acepta el formato generado por el workflow', () => {
        expect(validarManifiesto(manifiesto(), REPO).version).toBe('1.2.0');
    });

    it.each([
        ['URL de otro repositorio', { plataformas: { 'windows-x86_64-nsis': { url: 'https://github.com/otro/repo/releases/download/v1.2.0/a.exe', signature: FIRMA } } }],
        ['URL de otra versión', { plataformas: { 'windows-x86_64-nsis': { url: `https://github.com/${REPO}/releases/download/v1.1.0/a.exe`, signature: FIRMA } } }],
        ['URL fuera de github.com', { plataformas: { 'android-aarch64-apk': { url: 'https://ejemplo.com/a.apk' } } }],
        ['escritorio sin firma', { plataformas: { 'linux-x86_64-appimage': { url: `${BASE}/a.AppImage` } } }],
        ['plataforma desconocida', { plataformas: { 'macos-aarch64-app': { url: `${BASE}/a.app`, signature: FIRMA } } }],
        ['política desconocida', { politica: 'urgente' }],
        ['version_minima mayor que version', { version_minima: '1.3.0' }],
        ['versión no semver', { version: 'v1.2' }],
        ['esquema desconocido', { esquema: 2 }],
    ])('rechaza: %s', (_, cambios) => {
        expect(() => validarManifiesto(manifiesto(cambios), REPO)).toThrow(ErrorManifiesto);
    });
});

describe('GET /v1/{plataforma}/{arch}/{version}', () => {
    it('Windows NSIS: responde en el formato de tauri-plugin-updater con la política', async () => {
        githubResponde(manifiesto());
        const respuesta = await pedir('/v1/windows/x86_64/1.1.0?instalador=nsis');
        expect(respuesta.status).toBe(200);
        expect(respuesta.headers.get('Access-Control-Allow-Origin')).toBe('*');
        expect(await respuesta.json()).toEqual({
            version: '1.2.0',
            notes: 'Mejoras en el POS',
            pub_date: '2026-12-20T15:00:00.000Z',
            url: `${BASE}/Cigarreria-JJ_1.2.0_x64-setup.exe`,
            signature: FIRMA,
            sha256: SHA,
            politica: 'recomendada',
            politica_publicada: 'recomendada',
            version_minima: '1.0.0',
        });
        expect(simulador).toHaveBeenCalledWith(
            `https://github.com/${REPO}/releases/latest/download/actualizacion.json`,
            expect.objectContaining({ redirect: 'follow' }),
        );
    });

    it('elige el instalador: MSI, AppImage por defecto, deb y "unknown"', async () => {
        githubResponde(manifiesto());
        expect((await (await pedir('/v1/windows/x86_64/1.1.0?instalador=msi')).json()).url).toMatch(/\.msi$/);
        expect((await (await pedir('/v1/windows/x86_64/1.1.0?instalador=unknown')).json()).url).toMatch(/setup\.exe$/);
        expect((await (await pedir('/v1/linux/x86_64/1.1.0')).json()).url).toMatch(/\.AppImage$/);
        expect((await (await pedir('/v1/linux/x86_64/1.1.0?instalador=deb')).json()).url).toMatch(/\.deb$/);
    });

    it('Android: devuelve el APK sin firma de Tauri', async () => {
        githubResponde(manifiesto());
        const datos = await (await pedir('/v1/android/aarch64/1.1.0')).json();
        expect(datos.url).toBe(`${BASE}/Cigarreria-JJ_1.2.0_arm64.apk`);
        expect(datos).not.toHaveProperty('signature');
        expect(datos.sha256).toBe(SHA);
    });

    it('obligatoria por debajo de version_minima o del interruptor global', async () => {
        githubResponde(manifiesto({ politica: 'opcional', version_minima: '1.1.0' }));
        expect((await (await pedir('/v1/windows/x86_64/1.0.5')).json()).politica).toBe('obligatoria');
        expect((await (await pedir('/v1/windows/x86_64/1.1.0')).json()).politica).toBe('opcional');
        const global = await pedir('/v1/android/aarch64/1.1.0', { variables: { VERSION_MINIMA_GLOBAL: '1.1.1' } });
        expect((await global.json()).politica).toBe('obligatoria');
        const malEscrita = await pedir('/v1/android/aarch64/1.1.0', { variables: { VERSION_MINIMA_GLOBAL: 'uno' } });
        expect((await malEscrita.json()).politica).toBe('opcional');
    });

    it('204 si la app ya está al día o es más nueva', async () => {
        githubResponde(manifiesto());
        expect((await pedir('/v1/windows/x86_64/1.2.0')).status).toBe(204);
        expect((await pedir('/v1/windows/x86_64/1.3.0')).status).toBe(204);
    });

    it('204 si el Release no trae ese instalador', async () => {
        githubResponde(manifiesto());
        expect((await pedir('/v1/linux/x86_64/1.1.0?instalador=rpm')).status).toBe(204);
    });

    it.each([
        ['sin Release publicado (404)', () => new Response('Not Found', { status: 404 })],
        ['GitHub con error 500', () => new Response('error', { status: 500 })],
        ['JSON mal formado', () => new Response('{no es json')],
        ['manifiesto con URL ajena', () => Response.json(manifiesto({ plataformas: { 'windows-x86_64-nsis': { url: 'https://malo.example/a.exe', signature: FIRMA } } }))],
        ['GitHub no responde', () => Promise.reject(new TypeError('network error'))],
    ])('204 y la app sigue funcionando: %s', async (_, respuestaGithub) => {
        githubResponde(respuestaGithub);
        expect((await pedir('/v1/windows/x86_64/1.0.0')).status).toBe(204);
    });

    it.each([
        ['/v1/macos/x86_64/1.0.0', 'Plataforma no soportada'],
        ['/v1/windows/arm64/1.0.0', 'Arquitectura no soportada'],
        ['/v1/windows/x86_64/1.0', 'Versión inválida'],
        ['/v1/windows/x86_64/1.0.0-beta', 'Versión inválida'],
        ['/v1/windows/x86_64/1.0.0?instalador=apk', 'Instalador no soportado'],
        ['/v1/windows/x86_64/%E0%A4%A', 'Ruta mal codificada'],
    ])('400 con parámetros no permitidos: %s', async (ruta, mensaje) => {
        githubResponde(manifiesto());
        const respuesta = await pedir(ruta);
        expect(respuesta.status).toBe(400);
        expect((await respuesta.json()).error).toBe(mensaje);
    });

    it('consulta GitHub una sola vez gracias a la caché', async () => {
        githubResponde(manifiesto());
        await pedir('/v1/windows/x86_64/1.0.0');
        await pedir('/v1/linux/x86_64/1.0.0');
        await pedir('/v1/android/aarch64/1.0.0');
        expect(simulador).toHaveBeenCalledTimes(1);
    });

    it('usa la Cache API cuando la memoria del isolate se vacía', async () => {
        githubResponde(manifiesto());
        await pedir('/v1/windows/x86_64/1.0.0');
        vaciarCacheEnMemoria();
        expect((await pedir('/v1/windows/x86_64/1.0.0')).status).toBe(200);
        expect(simulador).toHaveBeenCalledTimes(1);
    });
});

describe('otras rutas', () => {
    it('GET /salud', async () => {
        const respuesta = await pedir('/salud');
        expect(respuesta.status).toBe(200);
        expect(await respuesta.json()).toEqual({ estado: 'ok' });
    });

    it('GET / muestra los enlaces de descarga del último Release', async () => {
        githubResponde(manifiesto());
        const respuesta = await pedir('/');
        expect(respuesta.status).toBe(200);
        expect(respuesta.headers.get('Content-Type')).toContain('text/html');
        const html = await respuesta.text();
        expect(html).toContain('Versión 1.2.0');
        expect(html).toContain(`${BASE}/Cigarreria-JJ_1.2.0_x64-setup.exe`);
        expect(html).toContain(`${BASE}/Cigarreria-JJ_1.2.0_arm64.apk`);
        expect(html).not.toContain('.rpm');
    });

    it('GET / sin Release publicado enlaza a GitHub', async () => {
        githubResponde('Not Found', 404);
        const html = await (await pedir('/')).text();
        expect(html).toContain('Todavía no hay una versión publicada');
        expect(html).toContain(`https://github.com/${REPO}/releases`);
    });

    it('solo admite GET, HEAD y OPTIONS', async () => {
        expect((await pedir('/salud', { metodo: 'POST' })).status).toBe(405);
        const opciones = await pedir('/v1/windows/x86_64/1.0.0', { metodo: 'OPTIONS' });
        expect(opciones.status).toBe(204);
        expect(opciones.headers.get('Access-Control-Allow-Methods')).toBe('GET, HEAD, OPTIONS');
        const cabeza = await pedir('/salud', { metodo: 'HEAD' });
        expect(cabeza.status).toBe(200);
        expect(await cabeza.text()).toBe('');
    });

    it('404 en rutas desconocidas', async () => {
        expect((await pedir('/v1/windows')).status).toBe(404);
        expect((await pedir('/otra')).status).toBe(404);
    });

    it('ORIGEN_RELEASES (solo desarrollo) admite localhost y nada más', async () => {
        const local = 'http://127.0.0.1:8790';
        const manifiestoLocal = manifiesto({
            plataformas: {
                'windows-x86_64-nsis': {
                    url: `${local}/${REPO}/releases/download/v1.2.0/Cigarreria-JJ_1.2.0_x64-setup.exe`,
                    signature: FIRMA,
                },
            },
        });
        githubResponde(manifiestoLocal);
        const respuesta = await pedir('/v1/windows/x86_64/1.0.0', { variables: { ORIGEN_RELEASES: local } });
        expect((await respuesta.json()).url).toMatch(/^http:\/\/127\.0\.0\.1:8790\//);
        expect(simulador).toHaveBeenLastCalledWith(
            `${local}/${REPO}/releases/latest/download/actualizacion.json`,
            expect.anything(),
        );

        // Un origen de internet se ignora: se consulta GitHub, y allí ese manifiesto (URL locales) se rechaza.
        vaciarCacheEnMemoria();
        const ajeno = await pedir('/v1/windows/x86_64/1.0.0', { variables: { ORIGEN_RELEASES: 'https://malo.example' } });
        expect(ajeno.status).toBe(204);
        expect(simulador).toHaveBeenLastCalledWith(
            `https://github.com/${REPO}/releases/latest/download/actualizacion.json`,
            expect.anything(),
        );
    });

    it('GITHUB_REPO mal configurado: sin actualizaciones', async () => {
        githubResponde(manifiesto());
        expect((await pedir('/v1/windows/x86_64/1.0.0', { variables: { GITHUB_REPO: 'no valido' } })).status).toBe(204);
        expect(simulador).not.toHaveBeenCalled();
    });
});
