// Pruebas de los scripts de publicación: node --test .github/scripts/pruebas/
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { validarManifiesto } from '../../../Infra/actualizaciones-worker/src/manifiesto.js';
import {
    archivosDelRelease,
    borrarFirmas,
    cambiarPolitica,
    crearManifiesto,
    notasRelease,
    sumasSha256,
    validarDatos,
} from '../generar-actualizacion.mjs';
import { recolectar } from '../recolectar-instaladores.mjs';

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'FabianAmaya8/Cigarreria';
const FIRMA = 'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkK';

let temporal;
beforeEach(() => {
    temporal = mkdtempSync(join(tmpdir(), 'publicacion-'));
});
afterEach(() => {
    rmSync(temporal, { recursive: true, force: true });
});

function escribir(ruta, contenido = 'binario') {
    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(ruta, contenido);
}

/** Simula la salida de `tauri build` (nombres con espacios, como los genera Tauri). */
function bundleSimulado(version, { conFirmas = true, extra = [] } = {}) {
    const bundle = join(temporal, 'bundle');
    const archivos = [
        `nsis/Cigarreria JJ_${version}_x64-setup.exe`,
        `msi/Cigarreria JJ_${version}_x64_es-ES.msi`,
        `appimage/Cigarreria JJ_${version}_amd64.AppImage`,
        `deb/Cigarreria JJ_${version}_amd64.deb`,
        `rpm/Cigarreria JJ-${version}-1.x86_64.rpm`,
        ...extra,
    ];
    for (const archivo of archivos) {
        escribir(join(bundle, archivo), `contenido de ${archivo}`);
        if (conFirmas) escribir(join(bundle, `${archivo}.sig`), `${FIRMA}\n`);
    }
    return bundle;
}

function releaseSimulado(version) {
    const salida = join(temporal, 'release');
    const bundle = bundleSimulado(version);
    recolectar({ plataforma: 'windows', bundle, version, salida });
    recolectar({ plataforma: 'linux', bundle, version, salida });
    escribir(join(salida, `Cigarreria-JJ_Android_${version}_arm64.apk`), 'apk');
    return salida;
}

describe('recolectar-instaladores', () => {
    it('copia instaladores y firmas a nombres estables sin espacios', () => {
        const bundle = bundleSimulado('1.2.0');
        const salida = join(temporal, 'salida');
        assert.deepEqual(recolectar({ plataforma: 'windows', bundle, version: '1.2.0', salida }), [
            'Cigarreria-JJ_Windows_1.2.0_x64-setup.exe',
            'Cigarreria-JJ_Windows_1.2.0_x64-setup.exe.sig',
            'Cigarreria-JJ_Windows_1.2.0_x64_es-ES.msi',
            'Cigarreria-JJ_Windows_1.2.0_x64_es-ES.msi.sig',
        ]);
        assert.deepEqual(recolectar({ plataforma: 'linux', bundle, version: '1.2.0', salida }), [
            'Cigarreria-JJ_Linux_1.2.0_amd64.AppImage',
            'Cigarreria-JJ_Linux_1.2.0_amd64.AppImage.sig',
            'Cigarreria-JJ_Linux_1.2.0_amd64.deb',
            'Cigarreria-JJ_Linux_1.2.0_amd64.deb.sig',
            'Cigarreria-JJ_Linux_1.2.0_x86_64.rpm',
            'Cigarreria-JJ_Linux_1.2.0_x86_64.rpm.sig',
        ]);
        assert.equal(
            readFileSync(join(salida, 'Cigarreria-JJ_Linux_1.2.0_x86_64.rpm'), 'utf8'),
            'contenido de rpm/Cigarreria JJ-1.2.0-1.x86_64.rpm',
        );
    });

    it('falla sin firmas, con otra versión o con instaladores duplicados', () => {
        const salida = join(temporal, 'salida');
        assert.throws(
            () => recolectar({ plataforma: 'windows', bundle: bundleSimulado('1.2.0', { conFirmas: false }), version: '1.2.0', salida }),
            /Falta la firma/,
        );
        rmSync(join(temporal, 'bundle'), { recursive: true });
        assert.throws(
            () => recolectar({ plataforma: 'windows', bundle: bundleSimulado('1.1.0'), version: '1.2.0', salida }),
            /hay 0/,
        );
        rmSync(join(temporal, 'bundle'), { recursive: true });
        const duplicado = bundleSimulado('1.2.0', { extra: ['nsis/Otra_1.2.0_x64-setup.exe'] });
        assert.throws(() => recolectar({ plataforma: 'windows', bundle: duplicado, version: '1.2.0', salida }), /hay 2/);
    });
});

describe('generar-actualizacion', () => {
    const datos = { version: '1.2.0', politica: 'recomendada', versionMinima: '1.0.0', notas: 'Línea 1\\nLínea 2' };

    it('crea un manifiesto que el Worker acepta', () => {
        const directorio = releaseSimulado('1.2.0');
        const manifiesto = crearManifiesto({ directorio, repo: REPO, fecha: new Date('2026-12-20T15:00:00Z'), ...datos });
        assert.equal(manifiesto.notas, 'Línea 1\nLínea 2');
        assert.equal(manifiesto.version_minima, '1.0.0');
        assert.deepEqual(Object.keys(manifiesto.plataformas), Object.keys(archivosDelRelease('1.2.0')));
        assert.equal(manifiesto.plataformas['windows-x86_64-nsis'].signature, FIRMA);
        assert.equal(manifiesto.plataformas['android-aarch64-apk'].signature, undefined);
        assert.equal(
            manifiesto.plataformas['android-aarch64-apk'].url,
            `https://github.com/${REPO}/releases/download/v1.2.0/Cigarreria-JJ_Android_1.2.0_arm64.apk`,
        );
        assert.deepEqual(validarManifiesto(manifiesto, REPO), manifiesto);
    });

    it('ORIGEN_RELEASES local para pruebas; cualquier otro origen se rechaza', () => {
        const directorio = releaseSimulado('1.2.0');
        const local = crearManifiesto({ directorio, repo: REPO, origen: 'http://127.0.0.1:8790', ...datos });
        assert.match(local.plataformas['windows-x86_64-nsis'].url, /^http:\/\/127\.0\.0\.1:8790\/FabianAmaya8\/Cigarreria\/releases\/download\/v1\.2\.0\//);
        assert.throws(() => crearManifiesto({ directorio, repo: REPO, origen: 'https://malo.example', ...datos }), /solo puede ser GitHub o localhost/);
    });

    it('SHA256SUMS.txt y notas del Release', () => {
        const directorio = releaseSimulado('1.2.0');
        const manifiesto = crearManifiesto({ directorio, repo: REPO, ...datos });
        const sumas = sumasSha256(manifiesto).trim().split('\n');
        assert.equal(sumas.length, 6);
        assert.match(sumas[5], /^[0-9a-f]{64} {2}Cigarreria-JJ_Android_1\.2\.0_arm64\.apk$/);
        const notas = notasRelease(manifiesto);
        assert.match(notas, /^Línea 1\nLínea 2\n/);
        assert.match(notas, /anteriores a la 1\.0\.0 deben actualizar/);
    });

    it('falla si falta un archivo o una firma', () => {
        const directorio = releaseSimulado('1.2.0');
        rmSync(join(directorio, 'Cigarreria-JJ_Android_1.2.0_arm64.apk'));
        assert.throws(() => crearManifiesto({ directorio, repo: REPO, ...datos }), /Falta Cigarreria-JJ_Android_1\.2\.0_arm64\.apk/);
        escribir(join(directorio, 'Cigarreria-JJ_Android_1.2.0_arm64.apk'));
        rmSync(join(directorio, 'Cigarreria-JJ_Linux_1.2.0_amd64.deb.sig'));
        assert.throws(() => crearManifiesto({ directorio, repo: REPO, ...datos }), /Falta la firma/);
    });

    it('los nombres llevan la plataforma y compilar-android.yml nombra el APK igual', () => {
        for (const { archivo } of Object.values(archivosDelRelease('1.2.0'))) {
            assert.match(archivo, /^Cigarreria-JJ_(Windows|Linux|Android)_1\.2\.0_/);
        }
        const workflow = readFileSync(join(SCRIPTS, '..', 'workflows', 'compilar-android.yml'), 'utf8');
        const nombre = workflow.match(/^\s*nombre="(.+)"\r?$/m)?.[1];
        assert.equal(nombre?.replaceAll('${VERSION}', '1.2.0'), archivosDelRelease('1.2.0')['android-aarch64-apk'].archivo);
    });

    it('borrarFirmas quita solo los .sig de los instaladores', () => {
        const directorio = releaseSimulado('1.2.0');
        escribir(join(directorio, 'otro.sig'), 'ajeno');
        assert.equal(borrarFirmas(directorio, '1.2.0').length, 5);
        assert.ok(existsSync(join(directorio, 'otro.sig')));
        assert.ok(existsSync(join(directorio, 'Cigarreria-JJ_Windows_1.2.0_x64-setup.exe')));
        assert.deepEqual(borrarFirmas(directorio, '1.2.0'), []);
    });

    it('valida versión, política, versión mínima y notas', () => {
        assert.throws(() => validarDatos({ ...datos, version: 'v1.2.0' }), /no es mayor\.menor\.parche/);
        assert.throws(() => validarDatos({ ...datos, politica: 'urgente' }), /política/);
        assert.throws(() => validarDatos({ ...datos, versionMinima: '1.3.0' }), /no puede ser mayor/);
        assert.throws(() => validarDatos({ ...datos, notas: '   ' }), /no pueden estar vacías/);
        assert.equal(validarDatos({ ...datos, versionMinima: ' ' }).versionMinima, null);
    });

    it('cambiar-politica conserva versión, archivos y firmas', () => {
        const manifiesto = crearManifiesto({ directorio: releaseSimulado('1.2.0'), repo: REPO, ...datos });
        const cambiado = cambiarPolitica(manifiesto, { politica: 'obligatoria', versionMinima: '', notas: '' });
        assert.equal(cambiado.politica, 'obligatoria');
        assert.equal(cambiado.version_minima, null);
        assert.equal(cambiado.notas, manifiesto.notas);
        assert.deepEqual(cambiado.plataformas, manifiesto.plataformas);
        assert.deepEqual(validarManifiesto(cambiado, REPO), cambiado);
    });

    it('CLI: crear y cambiar-politica toman los datos del entorno', () => {
        const directorio = releaseSimulado('1.2.0');
        const entorno = { ...process.env, VERSION: '1.2.0', POLITICA: 'opcional', VERSION_MINIMA: '', NOTAS: 'Notas', REPO };
        execFileSync(process.execPath, [join(SCRIPTS, 'generar-actualizacion.mjs'), 'crear', directorio], { env: entorno });
        const ruta = join(directorio, 'actualizacion.json');
        assert.equal(JSON.parse(readFileSync(ruta, 'utf8')).politica, 'opcional');
        assert.match(readFileSync(join(directorio, 'SHA256SUMS.txt'), 'utf8'), /Cigarreria-JJ_Windows_1\.2\.0_x64-setup\.exe/);
        assert.match(readFileSync(join(temporal, 'notas-release.md'), 'utf8'), /^Notas\n/);
        // Las firmas quedan dentro del manifiesto y los `.sig` no se suben al Release.
        assert.equal(JSON.parse(readFileSync(ruta, 'utf8')).plataformas['linux-x86_64-rpm'].signature, FIRMA);
        assert.deepEqual(readdirSync(directorio).filter((nombre) => nombre.endsWith('.sig')), []);

        execFileSync(process.execPath, [join(SCRIPTS, 'generar-actualizacion.mjs'), 'cambiar-politica', ruta], {
            env: { ...entorno, POLITICA: 'obligatoria', VERSION_MINIMA: '1.1.0', NOTAS: '' },
        });
        const cambiado = JSON.parse(readFileSync(ruta, 'utf8'));
        assert.equal(cambiado.politica, 'obligatoria');
        assert.equal(cambiado.version_minima, '1.1.0');

        assert.throws(
            () =>
                execFileSync(process.execPath, [join(SCRIPTS, 'generar-actualizacion.mjs'), 'cambiar-politica', ruta], {
                    env: { ...entorno, VERSION: '1.3.0' },
                    stdio: 'pipe',
                }),
            /no de la 1\.3\.0/,
        );
    });
});
