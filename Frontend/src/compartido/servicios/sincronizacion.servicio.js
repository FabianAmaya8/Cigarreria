import { urlBase } from "@/compartido/servicios/urlBase";
import { cabecerasDispositivo } from "@/compartido/servicios/dispositivo";
import {
    comprobarConexion,
    estaConectado,
    marcarConectado,
    marcarSinConexion,
    suscribirConexion,
} from "@/compartido/servicios/estadoConexion";
import { prefijosDeDominios } from "@/compartido/servicios/dominiosSincronizacion";

/**
 * Actualización en tiempo real entre dispositivos (PLAN_OFFLINE.md, fase A4). Tauri y web.
 *
 * Abre `GET /api/sincronizacion/eventos` (Server-Sent Events) con `fetch`, porque EventSource no
 * permite enviar la cabecera Authorization. El servidor solo avisa qué dominios cambiaron y su
 * versión (sin datos); aquí se comparan con las últimas conocidas y se invalidan las consultas de
 * esos dominios: React Query vuelve a pedir solo las que están en pantalla.
 *
 * - Época: si cambia (Redis se reinició o se vació), se actualiza todo una vez.
 * - Al reconectar, el evento `estado` trae todas las versiones: se pone al día con lo que cambió
 *   mientras no hubo conexión.
 * - Reconexión: 1 s, 2 s, 4 s… hasta 30 s; inmediata cuando el estado de conexión vuelve a «conectado».
 *   El servidor cierra el flujo a los 30 min: se reconecta al momento.
 * - Vigilancia: el servidor envía un ping cada 20 s; sin datos durante 50 s se da el flujo por
 *   perdido (conexión colgada) y se comprueba el servidor.
 * - El flujo activo también confirma que el servidor responde (estado de conexión, fase A3).
 */

const AGRUPAR_MS = 300;
const ESPERA_MAXIMA_MS = 30000;
const SIN_DATOS_MAX_MS = 50000;

let canalActivo = false;
const suscriptoresCanal = new Set();

function cambiarCanalActivo(valor) {
    if (canalActivo === valor) return;
    canalActivo = valor;
    suscriptoresCanal.forEach((alCambiar) => alCambiar());
}

/** true mientras el canal en tiempo real está abierto (el POS consulta menos seguido). */
export function sincronizacionActiva() {
    return canalActivo;
}

export function suscribirSincronizacion(alCambiar) {
    suscriptoresCanal.add(alCambiar);
    return () => suscriptoresCanal.delete(alCambiar);
}

/** Separa el texto recibido en eventos SSE completos; devuelve [eventos, resto]. */
function separarEventos(texto) {
    const bloques = texto.replace(/\r\n/g, "\n").split("\n\n");
    const resto = bloques.pop();
    const eventos = [];
    for (const bloque of bloques) {
        let nombre = "message";
        const datos = [];
        for (const linea of bloque.split("\n")) {
            if (!linea || linea.startsWith(":")) continue; // comentario (ping)
            const separador = linea.indexOf(":");
            const campo = separador === -1 ? linea : linea.slice(0, separador);
            const valor = separador === -1 ? "" : linea.slice(separador + 1).replace(/^ /, "");
            if (campo === "event") nombre = valor;
            else if (campo === "data") datos.push(valor);
        }
        if (datos.length) eventos.push({ nombre, datos: datos.join("\n") });
    }
    return [eventos, resto];
}

/**
 * Inicia la sincronización para la sesión actual. Devuelve la función que la detiene.
 * @param {import("@tanstack/react-query").QueryClient} queryClient
 * @param {{ invalidarAlIniciar?: boolean }} [opciones]  true en Tauri: la información recuperada
 *        del dispositivo puede ser antigua, así que la primera conexión la marca desactualizada.
 */
export function iniciarSincronizacion(queryClient, { invalidarAlIniciar = false } = {}) {
    let detenido = false;
    let controlador = null;
    let temporizadorReconexion = null;
    let intento = 0;

    // Últimas versiones conocidas (null hasta la primera conexión).
    let epoca = null;
    let versiones = null;
    let primeraConexion = true;

    // Dominios pendientes de invalidar (se agrupan AGRUPAR_MS).
    let pendientes = new Set();
    let todoPendiente = false;
    let temporizadorAgrupar = null;

    const aplicarPendientes = () => {
        temporizadorAgrupar = null;
        const todo = todoPendiente;
        const dominios = [...pendientes];
        pendientes = new Set();
        todoPendiente = false;
        const prefijos = todo ? null : prefijosDeDominios(dominios);
        if (prefijos === null) {
            queryClient.invalidateQueries();
            return;
        }
        prefijos.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
    };

    const programarInvalidacion = (dominios, todo = false) => {
        if (todo) todoPendiente = true;
        dominios.forEach((dominio) => pendientes.add(dominio));
        if (!todoPendiente && pendientes.size === 0) return;
        if (!temporizadorAgrupar) temporizadorAgrupar = setTimeout(aplicarPendientes, AGRUPAR_MS);
    };

    /** Compara un estado o aviso con lo conocido y programa lo que haya que actualizar. */
    const procesar = (datos) => {
        const nuevasVersiones = datos?.versiones || {};
        if (!datos?.epoca) return;

        if (epoca !== null && datos.epoca !== epoca) {
            // Redis se reinició: las versiones no son comparables.
            epoca = datos.epoca;
            versiones = { ...nuevasVersiones };
            programarInvalidacion([], true);
            return;
        }

        if (versiones === null) {
            // Primera conexión de la sesión: se toma como referencia.
            epoca = datos.epoca;
            versiones = { ...nuevasVersiones };
            if (primeraConexion && invalidarAlIniciar) programarInvalidacion([], true);
            primeraConexion = false;
            return;
        }

        const cambiados = Object.entries(nuevasVersiones)
            .filter(([dominio, version]) => version !== versiones[dominio])
            .map(([dominio]) => dominio);
        Object.assign(versiones, nuevasVersiones);
        programarInvalidacion(cambiados);
    };

    const programarReconexion = (inmediata = false) => {
        if (detenido) return;
        clearTimeout(temporizadorReconexion);
        const espera = inmediata ? 0 : Math.min(1000 * 2 ** intento, ESPERA_MAXIMA_MS);
        intento += 1;
        temporizadorReconexion = setTimeout(conectar, espera);
    };

    async function conectar() {
        if (detenido) return;
        // Sin conexión no se intenta: se espera a que estadoConexion la recupere.
        if (!estaConectado()) return;

        const token = localStorage.getItem("token");
        if (!token) return;

        controlador = new AbortController();
        const propio = controlador;
        let vigilancia = null;
        const vigilar = () => {
            clearTimeout(vigilancia);
            vigilancia = setTimeout(() => {
                propio.abort();
                comprobarConexion();
            }, SIN_DATOS_MAX_MS);
        };

        let perdidaDeRed = false;
        let cierreNormal = false;
        try {
            const url = await urlBase("/api/sincronizacion/eventos");
            vigilar();
            const respuesta = await fetch(url, {
                headers: { ...cabecerasDispositivo(), Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
                signal: propio.signal,
                cache: "no-store",
            });
            marcarConectado();

            if (!respuesta.ok || !respuesta.body) {
                // 401: la sesión se cerrará por su cuenta; 503: Redis no disponible. Se reintenta
                // con espera creciente sin tocar el estado de conexión (el servidor sí responde).
                return;
            }

            cambiarCanalActivo(true);
            intento = 0;
            const lector = respuesta.body.getReader();
            const decodificador = new TextDecoder();
            let resto = "";
            for (;;) {
                const { value, done } = await lector.read();
                if (done) break;
                vigilar();
                const [eventos, pendiente] = separarEventos(resto + decodificador.decode(value, { stream: true }));
                resto = pendiente;
                for (const { nombre, datos } of eventos) {
                    if (nombre !== "estado" && nombre !== "cambios") continue;
                    try {
                        procesar(JSON.parse(datos));
                    } catch {
                        // Aviso mal formado: se ignora.
                    }
                }
            }
            // Cierre normal del servidor (30 min): reconexión inmediata.
            cierreNormal = true;
        } catch (error) {
            if (error?.name !== "AbortError") perdidaDeRed = true;
        } finally {
            clearTimeout(vigilancia);
            cambiarCanalActivo(false);
            if (controlador === propio) controlador = null;
        }

        if (detenido) return;
        if (perdidaDeRed) {
            marcarSinConexion(); // reconecta al recuperarse (suscripción de abajo)
            return;
        }
        if (cierreNormal) intento = 0;
        programarReconexion(cierreNormal);
    }

    // Sin conexión (fase A3) se cierra el flujo, que puede haber quedado colgado (en Android, al
    // activar el modo avión la conexión no falla: se queda esperando). Al volver la conexión se
    // abre uno nuevo al momento y el evento `estado` pone al día lo que cambió mientras tanto.
    const dejarDeEscuchar = suscribirConexion(() => {
        if (detenido) return;
        if (!estaConectado()) {
            controlador?.abort();
            return;
        }
        if (!controlador) {
            intento = 0;
            programarReconexion(true);
        }
    });

    conectar();

    return () => {
        detenido = true;
        dejarDeEscuchar();
        clearTimeout(temporizadorReconexion);
        clearTimeout(temporizadorAgrupar);
        controlador?.abort();
        cambiarCanalActivo(false);
    };
}
