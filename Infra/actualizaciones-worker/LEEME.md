# Servidor de actualizaciones (Cloudflare Worker)

Responde a las apps instaladas de Cigarrería JJ (Windows, Linux y Android) si hay una versión nueva y
con qué política. Lee `actualizacion.json` del **último Release publicado** de
`FabianAmaya8/Cigarreria` (los borradores nunca llegan a las apps). Detalle en `PLAN_TAURI.md`, Fase 7.

**No usa ni necesita secretos**: el repositorio y sus Releases son públicos. Aunque alguien tomara
el control del Worker o de la cuenta de Cloudflare, no podría instalar nada: la app de escritorio solo
acepta instaladores firmados con la clave privada de Tauri, y Android solo acepta APK firmados con
el keystore de producción.

## Rutas

| Ruta | Respuesta |
|---|---|
| `GET /v1/{plataforma}/{arch}/{version_actual}?instalador=…` | `204` si la app está al día. Si no, JSON en el formato de `tauri-plugin-updater` (`version`, `notes`, `pub_date`, `url`, `signature`) más `politica` (efectiva), `politica_publicada`, `version_minima` y `sha256`. |
| `GET /` | Página de descarga para la primera instalación. |
| `GET /salud` | `{"estado":"ok"}`. |

Valores permitidos (cualquier otro → `400`):

| Plataforma | Arquitectura | Instalador (`?instalador=`) |
|---|---|---|
| `windows` | `x86_64` | `nsis` (por defecto), `msi` |
| `linux` | `x86_64` | `appimage` (por defecto), `deb`, `rpm` |
| `android` | `aarch64` | `apk` |

`instalador=unknown` (lo envía el updater cuando no sabe cómo se instaló la app) usa el de por defecto.

**Política efectiva:** `obligatoria` si el Release es obligatorio, si la app está por debajo de su
`version_minima` o por debajo de `VERSION_MINIMA_GLOBAL`; si no, la política del Release.

**Si GitHub falla** (no responde, error, manifiesto inválido o con URL fuera de los Releases del
repositorio), el Worker responde `204` y la app sigue funcionando sin actualizar.

**Caché:** el manifiesto se guarda 5 minutos (memoria del Worker + Cache API). Un cambio publicado
tarda como mucho unos 5 minutos en llegar.

## Variables (`wrangler.toml`)

| Variable | Valor |
|---|---|
| `GITHUB_REPO` | `FabianAmaya8/Cigarreria` |
| `ORIGEN_RELEASES` | **Solo para pruebas locales.** No existe en producción, donde siempre se usa `https://github.com`. Solo admite `http://localhost` o `http://127.0.0.1` (con puerto): ni mal configurada puede mandar las apps a otro sitio. |
| `VERSION_MINIMA_GLOBAL` | Vacío. Interruptor de emergencia: p. ej. `1.2.0` obliga a actualizar a toda app por debajo de esa versión, sin recompilar. Se cambia en el panel de Cloudflare (*Workers → cigarreria-actualizaciones → Settings → Variables and Secrets*). `keep_vars = true` hace que un nuevo despliegue no la borre. |

## Desarrollo y pruebas

```powershell
cd Infra\actualizaciones-worker
npm ci
npm test            # 38 pruebas dentro del runtime de Workers (workerd), con GitHub simulado
npm run dev         # servidor local en http://localhost:8787 que consulta GitHub de verdad
```

Prueba completa con una app instalada y un «Release» local: ver «Probar en local sin publicar nada» en
`Frontend/README.md`. La Cache API local persiste en `.wrangler/state/v3/cache`: bórrala si cambias el
manifiesto y quieres verlo al instante.

## Desplegar (lo haces tú, cuando se decida)

1. Cuenta gratuita de Cloudflare con el subdominio `*.workers.dev` elegido
   (*Workers & Pages → Overview*, o *Account settings → workers.dev subdomain*).
2. Desde esta carpeta:
   ```powershell
   npx wrangler login     # abre el navegador para autorizar a Wrangler en tu cuenta
   npx wrangler deploy
   ```
3. La URL queda en `https://cigarreria-actualizaciones.cigarreriajj.workers.dev` (la que usa la app). Comprobar:
   `https://…/salud` → `{"estado":"ok"}` y `https://…/` → página de descarga.

`npx wrangler deploy --dry-run` comprueba la configuración y el empaquetado sin publicar nada.
