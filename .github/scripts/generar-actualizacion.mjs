#!/usr/bin/env node
// Genera `actualizacion.json` (el manifiesto que lee el Worker de Cloudflare), `SHA256SUMS.txt` y
// las notas del Release a partir de los archivos ya recolectados (PLAN_TAURI.md, Fase 7).
//
// Los datos llegan por variables de entorno para no interpolar texto del usuario en el shell:
//   VERSION, POLITICA, VERSION_MINIMA (vacío = ninguna), NOTAS, REPO (propietario/nombre)
//   ORIGEN_RELEASES: solo para pruebas locales (http://localhost o http://127.0.0.1); por defecto GitHub.
//
// Uso:
//   node generar-actualizacion.mjs crear <carpeta con los archivos del Release>
//       (copia cada firma `.sig` dentro de actualizacion.json y luego borra los `.sig` de la carpeta:
//       nadie los descarga del Release, el Worker entrega la firma desde el manifiesto)
//   node generar-actualizacion.mjs cambiar-politica <ruta de actualizacion.json>
//       (usa POLITICA, VERSION_MINIMA y, si no está vacía, NOTAS; la versión y los archivos no cambian)

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const POLITICAS = ['opcional', 'recomendada', 'obligatoria'];
const PATRON_VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const PATRON_REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const MAXIMO_NOTAS = 10000;
const ORIGEN_GITHUB = 'https://github.com';
const PATRON_ORIGEN_LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/**
 * Nombre de cada archivo en el Release: `Cigarreria-JJ_<Plataforma>_<versión>_<arquitectura y formato>`.
 * Es la única definición: recolectar-instaladores.mjs la usa para el escritorio y una prueba comprueba
 * que compilar-android.yml nombre el APK igual. Sin tilde ni espacios porque GitHub cambia los
 * caracteres especiales de los nombres de archivo. Los de escritorio llevan además `<archivo>.sig`.
 */
export function archivosDelRelease(version) {
    return {
        'windows-x86_64-nsis': { archivo: `Cigarreria-JJ_Windows_${version}_x64-setup.exe`, firma: true },
        'windows-x86_64-msi': { archivo: `Cigarreria-JJ_Windows_${version}_x64_es-ES.msi`, firma: true },
        'linux-x86_64-appimage': { archivo: `Cigarreria-JJ_Linux_${version}_amd64.AppImage`, firma: true },
        'linux-x86_64-deb': { archivo: `Cigarreria-JJ_Linux_${version}_amd64.deb`, firma: true },
        'linux-x86_64-rpm': { archivo: `Cigarreria-JJ_Linux_${version}_x86_64.rpm`, firma: true },
        'android-aarch64-apk': { archivo: `Cigarreria-JJ_Android_${version}_arm64.apk`, firma: false },
    };
}

function compararVersiones(a, b) {
    const va = a.split('.').map(Number);
    const vb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (va[i] !== vb[i]) return va[i] - vb[i];
    return 0;
}

function validarVersion(valor, nombre) {
    if (!PATRON_VERSION.test(valor ?? '')) throw new Error(`${nombre} "${valor ?? ''}" no es mayor.menor.parche (ej. 1.2.0)`);
    return valor;
}

/** Valida y normaliza política, versión mínima y notas (las notas aceptan `\n` escrito a mano). */
export function validarDatos({ version, politica, versionMinima, notas, exigirNotas = true }) {
    validarVersion(version, 'La versión');
    if (!POLITICAS.includes(politica)) throw new Error(`La política "${politica}" no es ${POLITICAS.join(', ')}`);
    const minima = (versionMinima ?? '').trim() || null;
    if (minima !== null) {
        validarVersion(minima, 'La versión mínima');
        if (compararVersiones(minima, version) > 0) {
            throw new Error(`La versión mínima ${minima} no puede ser mayor que la versión ${version}`);
        }
    }
    const textoNotas = (notas ?? '').replace(/\\n/g, '\n').replace(/\r\n?/g, '\n').trim();
    if (exigirNotas && !textoNotas) throw new Error('Las notas de la versión no pueden estar vacías');
    if (textoNotas.length > MAXIMO_NOTAS) throw new Error(`Las notas superan ${MAXIMO_NOTAS} caracteres`);
    return { version, politica, versionMinima: minima, notas: textoNotas };
}

function sha256(ruta) {
    return createHash('sha256').update(readFileSync(ruta)).digest('hex');
}

/** Arma el manifiesto con URL, firma y SHA-256 de cada archivo. Falla si falta alguno. */
export function crearManifiesto({ directorio, repo, origen, fecha = new Date(), ...datos }) {
    if (!PATRON_REPO.test(repo ?? '')) throw new Error(`REPO "${repo ?? ''}" no es propietario/nombre`);
    const origenReleases = (origen ?? '').trim() || ORIGEN_GITHUB;
    if (origenReleases !== ORIGEN_GITHUB && !PATRON_ORIGEN_LOCAL.test(origenReleases)) {
        throw new Error(`ORIGEN_RELEASES "${origenReleases}" solo puede ser GitHub o localhost`);
    }
    const { version, politica, versionMinima, notas } = validarDatos(datos);
    const base = `${origenReleases}/${repo}/releases/download/v${version}`;

    const plataformas = {};
    for (const [clave, { archivo, firma }] of Object.entries(archivosDelRelease(version))) {
        const ruta = join(directorio, archivo);
        if (!existsSync(ruta)) throw new Error(`Falta ${archivo} en ${directorio}`);
        const entrada = { url: `${base}/${archivo}`, sha256: sha256(ruta) };
        if (firma) {
            if (!existsSync(`${ruta}.sig`)) throw new Error(`Falta la firma ${archivo}.sig`);
            entrada.signature = readFileSync(`${ruta}.sig`, 'utf8').trim();
            if (!/^[A-Za-z0-9+/=]{20,4096}$/.test(entrada.signature)) throw new Error(`La firma ${archivo}.sig no es válida`);
        }
        plataformas[clave] = entrada;
    }

    return {
        esquema: 1,
        version,
        politica,
        version_minima: versionMinima,
        notas,
        fecha: fecha.toISOString(),
        plataformas,
    };
}

/** Cambia la política (y opcionalmente las notas) de un manifiesto ya publicado. */
export function cambiarPolitica(manifiesto, { politica, versionMinima, notas }) {
    const datos = validarDatos({
        version: manifiesto.version,
        politica,
        versionMinima,
        notas: notas?.trim() ? notas : manifiesto.notas,
    });
    return { ...manifiesto, politica: datos.politica, version_minima: datos.versionMinima, notas: datos.notas };
}

/** Texto de SHA256SUMS.txt, en el formato de `sha256sum -c`. */
export function sumasSha256(manifiesto) {
    return Object.values(manifiesto.plataformas)
        .map((entrada) => `${entrada.sha256}  ${entrada.url.slice(entrada.url.lastIndexOf('/') + 1)}`)
        .join('\n')
        .concat('\n');
}

const DESCRIPCION_POLITICA = {
    opcional: 'Opcional: la app avisa, pero se puede seguir usando la versión anterior.',
    recomendada: 'Recomendada: la app la ofrece al iniciar.',
    obligatoria: 'Obligatoria: la app pide actualizar antes de continuar.',
};

/** Cuerpo del Release (público: no poner datos internos en las notas). */
export function notasRelease(manifiesto) {
    const nombre = (clave) => {
        const url = manifiesto.plataformas[clave]?.url;
        return url ? url.slice(url.lastIndexOf('/') + 1) : null;
    };
    const lineas = [
        manifiesto.notas,
        '',
        `**Actualización:** ${DESCRIPCION_POLITICA[manifiesto.politica]}`,
    ];
    if (manifiesto.version_minima) {
        lineas.push(`Las versiones anteriores a la ${manifiesto.version_minima} deben actualizar obligatoriamente.`);
    }
    lineas.push(
        '',
        '### Descargas',
        '',
        `- **Windows:** \`${nombre('windows-x86_64-nsis')}\` (recomendado) o \`${nombre('windows-x86_64-msi')}\`.`,
        `- **Linux:** \`${nombre('linux-x86_64-appimage')}\` (se actualiza solo), \`${nombre('linux-x86_64-deb')}\` o \`${nombre('linux-x86_64-rpm')}\`.`,
        `- **Android:** \`${nombre('android-aarch64-apk')}\` (64 bits).`,
        '',
        'Las huellas SHA-256 están en `SHA256SUMS.txt`. La app usa `actualizacion.json` (que incluye las firmas) para actualizarse.',
    );
    return lineas.join('\n').concat('\n');
}

/**
 * Borra de `directorio` los `.sig` de los instaladores: su contenido ya va en `actualizacion.json`
 * y el Release no necesita llevarlos. Devuelve los nombres borrados.
 */
export function borrarFirmas(directorio, version) {
    const borrados = [];
    for (const { archivo, firma } of Object.values(archivosDelRelease(version))) {
        const ruta = join(directorio, `${archivo}.sig`);
        if (firma && existsSync(ruta)) {
            rmSync(ruta);
            borrados.push(`${archivo}.sig`);
        }
    }
    return borrados;
}

function escribirJson(ruta, datos) {
    writeFileSync(ruta, `${JSON.stringify(datos, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [accion, ruta] = process.argv.slice(2);
    const datos = {
        politica: process.env.POLITICA,
        versionMinima: process.env.VERSION_MINIMA,
        notas: process.env.NOTAS,
    };
    try {
        if (accion === 'crear' && ruta) {
            const manifiesto = crearManifiesto({
                directorio: ruta,
                repo: process.env.REPO,
                origen: process.env.ORIGEN_RELEASES,
                version: process.env.VERSION,
                ...datos,
            });
            escribirJson(join(ruta, 'actualizacion.json'), manifiesto);
            writeFileSync(join(ruta, 'SHA256SUMS.txt'), sumasSha256(manifiesto));
            writeFileSync(join(ruta, '..', 'notas-release.md'), notasRelease(manifiesto));
            borrarFirmas(ruta, manifiesto.version);
            console.log(JSON.stringify({ ...manifiesto, plataformas: Object.keys(manifiesto.plataformas) }, null, 2));
        } else if (accion === 'cambiar-politica' && ruta) {
            const manifiesto = cambiarPolitica(JSON.parse(readFileSync(ruta, 'utf8')), datos);
            if (process.env.VERSION && process.env.VERSION !== manifiesto.version) {
                throw new Error(`actualizacion.json es de la versión ${manifiesto.version}, no de la ${process.env.VERSION}`);
            }
            escribirJson(ruta, manifiesto);
            writeFileSync(join(ruta, '..', 'notas-release.md'), notasRelease(manifiesto));
            console.log(`Versión ${manifiesto.version}: política ${manifiesto.politica}, versión mínima ${manifiesto.version_minima ?? 'ninguna'}`);
        } else {
            console.error('Uso: node generar-actualizacion.mjs <crear <carpeta> | cambiar-politica <actualizacion.json>>');
            process.exit(2);
        }
    } catch (error) {
        console.error(`::error::${error.message}`);
        process.exit(1);
    }
}
