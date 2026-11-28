import { solicitarJson } from "@/compartido/servicios/clienteApi";

/** @param {"mas_vendidos"|"menos_vendidos"|"mas_ingresos"|"menos_stock"} tipo */
export const obtenerEstadistica = (tipo, limite) =>
    solicitarJson(`/api/estadisticas/${tipo}?limit=${limite}`, {
        mensajeError: `Error en ${tipo}`,
    });
