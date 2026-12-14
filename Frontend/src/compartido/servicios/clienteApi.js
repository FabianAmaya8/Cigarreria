import { urlBase } from "@/compartido/servicios/urlBase";
import { cabecerasDispositivo } from "@/compartido/servicios/dispositivo";
import {
    comprobarConexion,
    estaConectado,
    marcarConectado,
    marcarSinConexion,
} from "@/compartido/servicios/estadoConexion";

/**
 * Cliente HTTP único del front. Los hooks nunca llaman `fetch` ni leen el token:
 * usan las funciones de `modulos/<modulo>/servicios/*.servicio.js`, que llaman a `solicitarJson`.
 */

export class ErrorApi extends Error {
    /**
     * @param {string} mensaje  Texto listo para mostrar al usuario.
     * @param {{ estado?: number, codigo?: string|null, detalle?: unknown }} [extra]
     */
    constructor(mensaje, { estado = 0, codigo = null, detalle = null } = {}) {
        super(mensaje);
        this.name = "ErrorApi";
        this.estado = estado;
        this.codigo = codigo;
        this.detalle = detalle;
    }
}

/** Arma "?a=1&b=2" con los valores no vacíos de un objeto de filtros. */
export function cadenaConsulta(filtros = {}) {
    const parametros = new URLSearchParams();
    Object.entries(filtros).forEach(([clave, valor]) => {
        if (valor !== undefined && valor !== null && valor !== "") parametros.set(clave, String(valor));
    });
    const texto = parametros.toString();
    return texto ? `?${texto}` : "";
}

/** Código de ErrorApi cuando una operación que modifica datos se intenta sin conexión. */
export const CODIGO_SIN_CONEXION = "SIN_CONEXION";

const MENSAJE_SIN_CONEXION =
    "Sin conexión con el servidor. Esta operación necesita conexión; inténtalo cuando vuelva.";

/**
 * Respuesta de una pasarela (p. ej. el proxy de Tailscale con el backend apagado): 502/503/504
 * sin JSON. El backend responde sus errores en JSON, así que esto significa que no se llegó a él.
 */
function esFallaDePasarela(respuesta) {
    const esJson = (respuesta.headers.get("content-type") || "").includes("application/json");
    return [502, 503, 504].includes(respuesta.status) && !esJson;
}

let manejadores = {};

/**
 * Registra qué hacer ante respuestas que afectan la sesión.
 * Devuelve una función para quitar el registro.
 */
export function registrarManejadorSesion(nuevos) {
    manejadores = nuevos || {};
    return () => {
        if (manejadores === nuevos) manejadores = {};
    };
}

function textoDeDetalle(detalle) {
    if (typeof detalle === "string") return detalle;
    if (Array.isArray(detalle)) {
        return detalle
            .map((item) => item?.msg || item?.message || JSON.stringify(item))
            .join(", ");
    }
    return null;
}

async function leerError(respuesta, mensajeError) {
    let detalle = null;
    let mensaje = null;
    const texto = await respuesta.text().catch(() => "");
    if (texto) {
        try {
            const datos = JSON.parse(texto);
            detalle = datos?.detail ?? datos;
            mensaje =
                textoDeDetalle(datos?.detail) ||
                // Detalle estructurado (p. ej. 409 de operaciones sin conexión): { mensaje, ... }.
                (typeof datos?.detail?.mensaje === "string" ? datos.detail.mensaje : null) ||
                (typeof datos?.message === "string" ? datos.message : null);
        } catch {
            mensaje = texto;
        }
    }
    return new ErrorApi(mensaje || mensajeError, {
        estado: respuesta.status,
        codigo: respuesta.headers.get("X-Error-Code"),
        detalle,
    });
}

/**
 * @param {string} endpoint  Ruta del backend, p. ej. "/api/compras/" (barra final igual que el backend).
 * @param {object} [opciones]
 * @param {"GET"|"POST"|"PUT"|"PATCH"|"DELETE"} [opciones.metodo]
 * @param {object|FormData|URLSearchParams} [opciones.cuerpo]
 * @param {Record<string,string>} [opciones.cabeceras]
 * @param {boolean} [opciones.autenticado]  false para login / registro.
 * @param {boolean} [opciones.formulario]   envía x-www-form-urlencoded (login OAuth2).
 * @param {string} [opciones.mensajeError]  texto si el backend no envía `detail`.
 */
export async function solicitarJson(endpoint, {
    metodo = "GET",
    cuerpo,
    cabeceras = {},
    autenticado = true,
    formulario = false,
    mensajeError = "Error en la solicitud",
    // Milisegundos; si el servidor no responde a tiempo se trata como falta de conexión. Sin valor no
    // hay límite (comportamiento de siempre). Lo usa la cola de operaciones (PLAN_OFFLINE.md, B2).
    tiempoLimite,
} = {}) {
    let url;
    try {
        url = await urlBase(endpoint);
    } catch (error) {
        // Sin servidor configurado (solo posible en la app instalada): se trata como falta de conexión.
        throw new ErrorApi(error.message, { estado: 0 });
    }
    // Sin conexión, lo que modifica datos no se intenta (PLAN_OFFLINE.md, A3): se comprueba el
    // servidor al momento y, si no responde, se avisa de inmediato en lugar de esperar a la red.
    if (metodo !== "GET" && !estaConectado() && !(await comprobarConexion())) {
        throw new ErrorApi(MENSAJE_SIN_CONEXION, { estado: 0, codigo: CODIGO_SIN_CONEXION });
    }

    const token = autenticado ? localStorage.getItem("token") : null;
    // Identificación de la instalación (PLAN_OFFLINE.md, 2.5): informativa, nunca autoriza.
    const headers = { ...cabecerasDispositivo(), ...cabeceras };
    if (token) headers.Authorization = `Bearer ${token}`;

    const opciones = { method: metodo, headers };
    if (tiempoLimite && typeof AbortSignal !== "undefined" && AbortSignal.timeout) {
        opciones.signal = AbortSignal.timeout(tiempoLimite);
    }
    if (cuerpo !== undefined) {
        if (cuerpo instanceof FormData) {
            opciones.body = cuerpo;
        } else if (formulario || cuerpo instanceof URLSearchParams) {
            headers["Content-Type"] = "application/x-www-form-urlencoded";
            opciones.body = cuerpo instanceof URLSearchParams ? cuerpo : new URLSearchParams(cuerpo);
        } else {
            headers["Content-Type"] = "application/json";
            opciones.body = JSON.stringify(cuerpo);
        }
    }

    let respuesta;
    try {
        respuesta = await fetch(url, opciones);
    } catch {
        marcarSinConexion();
        throw new ErrorApi("No se pudo conectar con el servidor", { estado: 0 });
    }

    if (esFallaDePasarela(respuesta)) {
        marcarSinConexion();
        throw new ErrorApi("No se pudo conectar con el servidor", { estado: 0 });
    }
    marcarConectado();

    if (!respuesta.ok) {
        const error = await leerError(respuesta, mensajeError);
        if (error.estado === 401 && token) manejadores.alSesionInvalida?.(error);
        if (error.estado === 403 && error.codigo === "PASSWORD_CHANGE_REQUIRED") {
            manejadores.alCambioContrasenaRequerido?.(error);
        }
        throw error;
    }

    if (respuesta.status === 204) return null;

    const tipo = respuesta.headers.get("content-type") || "";
    return tipo.includes("application/json") ? respuesta.json() : respuesta.text();
}
