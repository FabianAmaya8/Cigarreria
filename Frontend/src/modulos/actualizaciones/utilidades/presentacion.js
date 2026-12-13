/**
 * Qué se muestra para una actualización según su política (PLAN_TAURI.md, Fase 7.4):
 *
 * - `opcional`: aviso discreto, con "No recordar esta versión".
 * - `recomendada`: diálogo con las notas ("Actualizar ahora" / "Más tarde"); tras "Más tarde",
 *   aviso discreto hasta el próximo inicio.
 * - `obligatoria`: pantalla de bloqueo con solo "Actualizar".
 *
 * Nunca interrumpe una venta: en el POS y en las mesas solo se muestra el aviso, y el diálogo o el
 * bloqueo aparecen al salir de ahí.
 */

const RUTAS_DE_VENTA = /^\/(pos|mesas)(\/|$)/i;

export function esRutaDeVenta(ruta) {
    return RUTAS_DE_VENTA.test(ruta ?? "");
}

/**
 * @returns {"ninguno" | "aviso" | "dialogo" | "bloqueo"}
 */
export function modoVisible({ actualizacion, enVenta = false, omitida = null, pospuesta = null, avisoCerrado = null, dialogoAbierto = false }) {
    if (!actualizacion) return "ninguno";
    const { politica, version } = actualizacion;

    // Durante una venta, la obligatoria solo se abre si el usuario lo pide, y se puede cerrar.
    if (politica === "obligatoria") return !enVenta ? "bloqueo" : dialogoAbierto ? "dialogo" : "aviso";
    if (dialogoAbierto) return "dialogo";
    if (avisoCerrado === version) return "ninguno";
    if (politica === "recomendada") return enVenta || pospuesta === version ? "aviso" : "dialogo";
    return omitida === version ? "ninguno" : "aviso";
}

/** Texto del progreso de descarga (el tamaño total puede no conocerse). */
export function textoProgreso(progreso) {
    if (!progreso) return "Preparando la descarga…";
    const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1).replace(".", ",");
    if (progreso.terminado) return "Instalando…";
    if (progreso.total > 0) {
        const porcentaje = Math.min(100, Math.round((progreso.descargado / progreso.total) * 100));
        return `Descargando… ${porcentaje} % (${mb(progreso.descargado)} de ${mb(progreso.total)} MB)`;
    }
    return `Descargando… ${mb(progreso.descargado)} MB`;
}
