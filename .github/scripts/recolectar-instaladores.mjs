#!/usr/bin/env node
// Copia los instaladores que genera `tauri build` (y sus firmas .sig) a nombres estables y sin
// espacios, que son los que se suben al Release (PLAN_TAURI.md, Fase 7). GitHub cambia los
// espacios de los nombres de archivo por puntos, así que es mejor fijarlos aquí. Los nombres
// (`Cigarreria-JJ_<Plataforma>_<versión>_…`) vienen de `archivosDelRelease` en generar-actualizacion.mjs.
//
// Uso: node recolectar-instaladores.mjs <windows|linux> <carpeta bundle> <versión> <carpeta salida>

import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { archivosDelRelease } from './generar-actualizacion.mjs';

// El nombre final de cada formato sale de su plataforma en actualizacion.json.
const destino = (clave) => (version) => archivosDelRelease(version)[clave].archivo;

export const INSTALADORES = {
    windows: [
        { carpeta: 'nsis', sufijo: '_x64-setup.exe', destino: destino('windows-x86_64-nsis') },
        { carpeta: 'msi', sufijo: '_x64_es-ES.msi', destino: destino('windows-x86_64-msi') },
    ],
    linux: [
        { carpeta: 'appimage', sufijo: '_amd64.AppImage', destino: destino('linux-x86_64-appimage') },
        { carpeta: 'deb', sufijo: '_amd64.deb', destino: destino('linux-x86_64-deb') },
        { carpeta: 'rpm', sufijo: '.x86_64.rpm', destino: destino('linux-x86_64-rpm') },
    ],
};

/**
 * Busca en `bundle` el instalador de cada formato de la plataforma para `version`, lo copia a
 * `salida` con su nombre estable y, si `exigirFirmas`, también su `.sig` (sin él falla).
 * Devuelve los nombres copiados.
 */
export function recolectar({ plataforma, bundle, version, salida, exigirFirmas = true }) {
    const formatos = INSTALADORES[plataforma];
    if (!formatos) throw new Error(`Plataforma desconocida: ${plataforma}`);
    mkdirSync(salida, { recursive: true });

    const copiados = [];
    for (const formato of formatos) {
        const carpeta = join(bundle, formato.carpeta);
        const candidatos = existsSync(carpeta)
            ? readdirSync(carpeta).filter(
                  (nombre) =>
                      nombre.endsWith(formato.sufijo) &&
                      (nombre.includes(`_${version}_`) || nombre.includes(`-${version}-`)) &&
                      statSync(join(carpeta, nombre)).isFile(),
              )
            : [];
        if (candidatos.length !== 1) {
            throw new Error(
                `Se esperaba un instalador *${formato.sufijo} de la versión ${version} en ${carpeta} y hay ${candidatos.length}: ${candidatos.join(', ') || 'ninguno'}`,
            );
        }
        const origen = join(carpeta, candidatos[0]);
        const destino = formato.destino(version);
        if (exigirFirmas && !existsSync(`${origen}.sig`)) {
            throw new Error(`Falta la firma ${origen}.sig (¿está TAURI_SIGNING_PRIVATE_KEY y createUpdaterArtifacts?)`);
        }
        copyFileSync(origen, join(salida, destino));
        copiados.push(destino);
        if (existsSync(`${origen}.sig`)) {
            copyFileSync(`${origen}.sig`, join(salida, `${destino}.sig`));
            copiados.push(`${destino}.sig`);
        }
    }
    return copiados;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [plataforma, bundle, version, salida] = process.argv.slice(2);
    if (!salida) {
        console.error('Uso: node recolectar-instaladores.mjs <windows|linux> <carpeta bundle> <versión> <carpeta salida>');
        process.exit(2);
    }
    try {
        for (const nombre of recolectar({ plataforma, bundle, version, salida })) console.log(nombre);
    } catch (error) {
        console.error(`::error::${error.message}`);
        process.exit(1);
    }
}
