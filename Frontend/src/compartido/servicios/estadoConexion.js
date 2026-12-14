import { onlineManager } from "@tanstack/react-query";
import { obtenerUrlBackend, probarConexion } from "@/compartido/servicios/urlBase";

/**
 * Estado real de la conexión con el servidor (PLAN_OFFLINE.md, fase A3).
 *
 * `navigator.onLine` solo dice si el equipo tiene red; con Tailscale puede haber red y no
 * llegar al servidor. Aquí la conexión se da por perdida cuando una petición no llega al
 * servidor (clienteApi.js) o el sistema avisa que no hay red, y se da por recuperada cuando
 * vuelve a responder (cualquier respuesta del backend, incluso un 401).
 *
 * Este estado alimenta el `onlineManager` de React Query: sin conexión, las consultas se
 * pausan y siguen mostrando la última información (en memoria o guardada en el dispositivo)
 * en lugar de pasar a error; al volver, se reanudan y se actualizan solas.
 *
 * Sin conexión se comprueba el servidor cada INTERVALOS_MS (creciente) y también al volver la
 * red del sistema o al traer la app al frente.
 */

const INTERVALOS_MS = [3000, 5000, 10000, 20000, 30000];

let conectado = typeof navigator === "undefined" ? true : navigator.onLine !== false;
// Momento en que se perdió la conexión (null si hay conexión).
let desde = conectado ? null : Date.now();
let estado = { conectado, desde };

const suscriptores = new Set();
let temporizador = null;
let intento = 0;
let comprobando = null;
let iniciado = false;

function publicar() {
    estado = { conectado, desde };
    onlineManager.setOnline(conectado);
    suscriptores.forEach((alCambiar) => alCambiar());
}

function programarComprobacion() {
    clearTimeout(temporizador);
    if (conectado) return;
    const espera = INTERVALOS_MS[Math.min(intento, INTERVALOS_MS.length - 1)];
    intento += 1;
    temporizador = setTimeout(() => comprobarConexion(), espera);
}

/** El servidor respondió: hay conexión. */
export function marcarConectado() {
    clearTimeout(temporizador);
    intento = 0;
    if (conectado) return;
    conectado = true;
    desde = null;
    publicar();
}

/** Una petición no llegó al servidor: se pasa a «sin conexión» y se empieza a comprobar. */
export function marcarSinConexion() {
    if (!conectado) return;
    conectado = false;
    desde = Date.now();
    intento = 0;
    publicar();
    programarComprobacion();
}

/**
 * Comprueba ahora si el servidor responde y actualiza el estado. Devuelve true si responde.
 * Si ya hay una comprobación en curso, espera esa misma.
 */
export function comprobarConexion() {
    if (comprobando) return comprobando;
    const base = obtenerUrlBackend();
    if (!base) return Promise.resolve(conectado);

    comprobando = probarConexion(base)
        .then(({ ok }) => {
            if (ok) marcarConectado();
            else if (conectado) marcarSinConexion();
            else programarComprobacion();
            return ok;
        })
        .finally(() => {
            comprobando = null;
        });
    return comprobando;
}

export function estaConectado() {
    return conectado;
}

/** Para useSyncExternalStore. */
export function suscribirConexion(alCambiar) {
    suscriptores.add(alCambiar);
    return () => suscriptores.delete(alCambiar);
}

export function obtenerEstadoConexion() {
    return estado;
}

/**
 * Sustituye el detector por defecto de React Query (solo `navigator.onLine`) por este.
 * Se llama una vez al cargar la app.
 */
export function iniciarEstadoConexion() {
    if (iniciado || typeof window === "undefined") return;
    iniciado = true;

    onlineManager.setEventListener((setOnline) => {
        const alPerderRed = () => marcarSinConexion();
        // Volver a tener red no garantiza llegar al servidor: se comprueba.
        const alRecuperarRed = () => {
            if (!conectado) comprobarConexion();
        };
        const alMostrar = () => {
            if (document.visibilityState === "visible" && !conectado) comprobarConexion();
        };
        window.addEventListener("offline", alPerderRed);
        window.addEventListener("online", alRecuperarRed);
        document.addEventListener("visibilitychange", alMostrar);
        setOnline(conectado);
        return () => {
            window.removeEventListener("offline", alPerderRed);
            window.removeEventListener("online", alRecuperarRed);
            document.removeEventListener("visibilitychange", alMostrar);
        };
    });

    if (!conectado) programarComprobacion();
}
