import { cadenaConsulta, solicitarJson } from "@/compartido/servicios/clienteApi";

/**
 * Consumo propio agrupado por producto (solo administrador).
 * Filtros: desde, hasta (días del negocio AAAA-MM-DD).
 * Respuesta: { registros, unidades, productos: [{ id_producto, producto, unidad_medida, unidades, registros }] }.
 */
export const obtenerResumenConsumoPropio = (filtros = {}) =>
    solicitarJson(`/api/inventario/consumo-propio/resumen${cadenaConsulta(filtros)}`, {
        mensajeError: "Error al obtener el resumen de consumo propio",
    });
