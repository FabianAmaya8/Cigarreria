// Dinero: compartido/utilidades/formato.js · Fechas: compartido/utilidades/fechas.js

export function clampPercent(value) {
    if (Number.isNaN(value)) return 0;
    return Math.max(0, Math.min(100, value));
}

export function detactarEstadoCierre(totalCierre, totalAsignado, totalDisponible){
    const estado = totalCierre <= 0
        ? "Sin datos"
        : totalDisponible <= 0
        ? "Distribución completa"
        : totalAsignado <= 0
        ? "Pendiente"
        : "En progreso"

    const title = totalCierre <= 0
        ? "Sin datos"
        : totalDisponible <= 0
        ? "Distribución completa"
        : totalAsignado <= 0
        ? "Pendiente"
        : "En progreso"

    return {
        estado,
        title
    }
}