import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { readFileSync } from 'node:fs'

/*
 * Colores del manifest y de la barra del navegador instalado.
 * Mantenerlos iguales a <meta name="theme-color"> en index.html.
 * Valores provisionales tomados del tema oscuro (Global.Oscuro.scss).
 */
const PWA_THEME_COLOR = '#9a2228'
const PWA_BACKGROUND_COLOR = '#151214'

/*
 * Modo `tauri` (`npm run dev:tauri` / `npm run build:tauri`, usados por src-tauri/tauri.conf.json):
 * la app instalada no usa manifest ni service worker, y el servidor de desarrollo
 * escucha en la IP que indique Tauri para poder probar en un teléfono Android.
 */
const TAURI_DEV_HOST = process.env.TAURI_DEV_HOST

// Versión de la app (la misma que usa Tauri): se muestra en el pie de página.
const VERSION_APP = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const esTauri = mode === 'tauri'

  return {
    define: {
      'import.meta.env.VITE_VERSION_APP': JSON.stringify(VERSION_APP),
    },
    // Deja visibles en consola los errores de compilación de Rust.
    clearScreen: !esTauri,
    plugins: [
      react(),
      VitePWA({
        // Sin PWA dentro de Tauri: no se genera manifest ni se registra el service worker.
        disable: esTauri,
        // El nuevo service worker se activa solo; el script de registro se inyecta
        // en index.html durante el build (no hace falta código en main.jsx).
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        manifestFilename: 'manifest.webmanifest',
        // Los iconos aún no existen: no se agregan a la precarga.
        includeManifestIcons: false,
        manifest: {
          id: '/',
          name: 'Cigarrería JJ',
          short_name: 'Cigarrería JJ',
          description: 'Punto de venta, inventario y finanzas de Cigarrería JJ.',
          lang: 'es',
          dir: 'ltr',
          // Rutas relativas a la raíz del dominio: funcionan igual en Vercel,
          // en el dominio HTTPS de Tailscale y en localhost.
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          theme_color: PWA_THEME_COLOR,
          background_color: PWA_BACKGROUND_COLOR,
          // Archivos pendientes de agregar en public/icons/ (ver public/icons/LEEME.md).
          // Chrome exige al menos un icono de 192x192 y otro de 512x512 para instalar.
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Sin modo offline ni caché todavía: no se precarga nada, no hay
          // respaldo de navegación y no hay estrategias para la API. Todas las
          // peticiones (incluidas las del backend, que vive en otro origen) van a la red.
          globPatterns: [],
          navigateFallback: null,
          // Única ruta declarada: las navegaciones del propio sitio van siempre a
          // la red (NetworkOnly no guarda nada). Workbox exige al menos una ruta
          // o un archivo precargado para generar el service worker.
          runtimeCaching: [
            {
              urlPattern: ({ request, sameOrigin }) => sameOrigin && request.mode === 'navigate',
              handler: 'NetworkOnly',
            },
          ],
          cleanupOutdatedCaches: true,
        },
        // Service worker también en `npm run dev` para probar la instalación en localhost.
        devOptions: {
          enabled: true,
          type: 'module',
          navigateFallback: undefined,
        },
      }),
    ],
    server: {
      port: 3001,
      // Tauri espera exactamente este puerto (devUrl en tauri.conf.json).
      strictPort: esTauri,
      host: esTauri && TAURI_DEV_HOST ? TAURI_DEV_HOST : undefined,
      hmr: esTauri && TAURI_DEV_HOST ? { protocol: 'ws', host: TAURI_DEV_HOST, port: 3002 } : undefined,
      watch: {
        // Los cambios en Rust los vigila Tauri, no Vite.
        ignored: ['**/src-tauri/**'],
      },
    },
    optimizeDeps: {
      // Solo la app: evita que Vite recorra los .html que genera Rust en src-tauri/target.
      entries: ['index.html'],
    },
    resolve:{
      alias:{
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      }
    }
  }
})
