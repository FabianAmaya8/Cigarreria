// Página pública de descarga para la primera instalación (GET /).

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escaparHtml(texto) {
    return String(texto).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const GRUPOS = [
    {
        titulo: 'Windows',
        opciones: [
            { clave: 'windows-x86_64-nsis', texto: 'Instalador .exe', recomendado: true },
            { clave: 'windows-x86_64-msi', texto: 'Instalador .msi (para todo el equipo)' },
        ],
        nota: 'Si Windows muestra «Windows protegió su PC», pulsa «Más información» y luego «Ejecutar de todas formas».',
    },
    {
        titulo: 'Linux',
        opciones: [
            { clave: 'linux-x86_64-appimage', texto: 'AppImage (cualquier distribución)', recomendado: true },
            { clave: 'linux-x86_64-deb', texto: 'Paquete .deb (Ubuntu, Debian)' },
            { clave: 'linux-x86_64-rpm', texto: 'Paquete .rpm (Fedora)' },
        ],
        nota: 'El AppImage se actualiza solo. Antes de abrirlo, dale permiso de ejecución.',
    },
    {
        titulo: 'Android',
        opciones: [{ clave: 'android-aarch64-apk', texto: 'APK (teléfonos de 64 bits)', recomendado: true }],
        nota: 'La primera vez Android pedirá permitir «Instalar apps desconocidas» para el navegador.',
    },
];

function opcionHtml(manifiesto, opcion) {
    const entrada = manifiesto.plataformas[opcion.clave];
    if (!entrada) return '';
    const huella = entrada.sha256
        ? `<code title="SHA-256">SHA-256: ${escaparHtml(entrada.sha256)}</code>`
        : '';
    return `<li><a class="${opcion.recomendado ? 'boton principal' : 'boton'}" href="${escaparHtml(entrada.url)}">${escaparHtml(opcion.texto)}</a>${huella}</li>`;
}

export function paginaDescarga(manifiesto, repo) {
    const releases = `https://github.com/${repo}/releases`;
    let contenido;
    if (!manifiesto) {
        contenido = `<p>Todavía no hay una versión publicada o no se pudo consultar. Revisa los <a href="${escaparHtml(releases)}">Releases en GitHub</a>.</p>`;
    } else {
        const fecha = new Date(manifiesto.fecha).toLocaleDateString('es-CO', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            timeZone: 'America/Bogota',
        });
        const grupos = GRUPOS.map((grupo) => {
            const opciones = grupo.opciones.map((opcion) => opcionHtml(manifiesto, opcion)).join('');
            if (!opciones) return '';
            return `<section><h2>${escaparHtml(grupo.titulo)}</h2><ul>${opciones}</ul><p class="nota">${escaparHtml(grupo.nota)}</p></section>`;
        }).join('');
        contenido = `<p class="version">Versión ${escaparHtml(manifiesto.version)} · ${escaparHtml(fecha)}</p>${grupos}
<p class="pie">Las versiones instaladas se actualizan desde la propia app. <a href="${escaparHtml(releases)}">Todas las versiones</a></p>`;
    }

    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Descargar Cigarrería JJ</title>
<style>
:root { color-scheme: light dark; --fondo: #f6f4f2; --texto: #1d1a1c; --tarjeta: #fff; --acento: #b3261e; --suave: #6b6468; }
@media (prefers-color-scheme: dark) { :root { --fondo: #151214; --texto: #f1ecee; --tarjeta: #221d20; --suave: #aaa1a6; } }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: var(--fondo); color: var(--texto); }
main { max-width: 42rem; margin: 0 auto; padding: 2rem 1rem; }
h1 { margin: 0 0 .25rem; font-size: 1.75rem; }
.version, .nota, .pie { color: var(--suave); }
section { background: var(--tarjeta); border-radius: .75rem; padding: 1rem 1.25rem; margin: 1rem 0; }
h2 { margin: 0 0 .75rem; font-size: 1.2rem; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: .6rem; }
li { display: grid; gap: .25rem; }
.boton { display: inline-block; padding: .6rem .9rem; border-radius: .5rem; border: 1px solid var(--acento); color: var(--acento); text-decoration: none; font-weight: 600; }
.boton.principal { background: var(--acento); color: #fff; }
code { font-size: .72rem; color: var(--suave); word-break: break-all; }
.nota { font-size: .9rem; margin: .75rem 0 0; }
a { color: var(--acento); }
</style>
</head>
<body>
<main>
<h1>Cigarrería JJ</h1>
${contenido}
</main>
</body>
</html>`;
}
