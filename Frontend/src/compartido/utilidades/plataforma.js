/**
 * Detección del entorno en que corre el frontend.
 * Tauri inyecta `window.__TAURI_INTERNALS__` en su WebView; en el navegador (web o PWA) no existe.
 */
export function esTauri() {
    return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
