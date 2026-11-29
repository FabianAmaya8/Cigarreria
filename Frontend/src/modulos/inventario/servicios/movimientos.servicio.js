import { cadenaConsulta, solicitarJson } from "@/compartido/servicios/clienteApi";

/**
 * Registro de movimientos de inventario (solo consulta).
 * Filtros: desde, hasta (días del negocio AAAA-MM-DD), id_producto, id_presentacion,
 * tipo, id_almacen, id_usuario, buscar, pagina, limite.
 * Respuesta: { total, pagina, limite, items }.
 */
export const obtenerMovimientos = (filtros = {}) =>
    solicitarJson(`/api/inventario/movimientos${cadenaConsulta(filtros)}`, {
        mensajeError: "Error al obtener los movimientos de inventario",
    });
