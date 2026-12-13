import {
    guardarUrlBackend,
    normalizarUrlBackend,
    obtenerUrlBackend,
    obtenerUrlCompilada,
    probarConexion,
    restablecerUrlBackend,
} from "@/compartido/servicios/urlBase";

/**
 * Cambia el servidor del backend de la app instalada (solo administradores).
 *
 * Nada se guarda hasta que:
 *  1. la dirección es válida y en ella responde el backend de la Cigarrería, y
 *  2. un servidor confirma que la sesión es de un administrador (rol 1 leído de su base de datos,
 *     no del token guardado en el equipo): el nuevo o, si allí la sesión no existe (p. ej. al pasar
 *     de producción a desarrollo), el actual.
 * Si algo falla se lanza un Error con el motivo y la dirección anterior sigue en uso.
 *
 * @param {{ url?: string, predeterminado?: boolean, token: string|null }} datos
 *   `predeterminado`: volver a la dirección incluida al compilar en lugar de `url`.
 * @returns {Promise<{ url: string, sesionValida: boolean }>}
 *   `sesionValida`: el nuevo servidor reconoce la sesión como administrador; si no, hay que volver
 *   a iniciar sesión allí.
 */
export async function cambiarServidor({ url, predeterminado = false, token }) {
    const nueva = predeterminado ? obtenerUrlCompilada() : normalizarUrlBackend(url);
    if (!nueva) throw new Error("Esta instalación no trae un servidor predeterminado.");
    if (!token) throw new Error("Inicia sesión como administrador para cambiar el servidor.");

    const enNuevo = await probarConexion(nueva, { token });
    if (!enNuevo.ok) throw new Error(`${enNuevo.mensaje} Se mantiene el servidor anterior.`);

    let esAdministrador = enNuevo.rol === 1;
    const actual = obtenerUrlBackend();
    if (!esAdministrador && actual && actual !== nueva) {
        esAdministrador = (await probarConexion(actual, { token })).rol === 1;
    }
    if (!esAdministrador) {
        throw new Error("Solo un administrador puede cambiar el servidor y el servidor no lo confirmó. Se mantiene el servidor anterior.");
    }

    if (predeterminado) restablecerUrlBackend();
    else guardarUrlBackend(nueva);
    return { url: nueva, sesionValida: enNuevo.rol === 1 };
}
