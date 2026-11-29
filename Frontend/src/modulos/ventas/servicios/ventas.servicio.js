import { cadenaConsulta, solicitarJson } from "@/compartido/servicios/clienteApi";

/**
 * Historial de ventas (solo consulta).
 * Filtros: desde, hasta (días del negocio AAAA-MM-DD), id_usuario, estado, buscar
 * (número de venta o producto), pagina, limite.
 * Respuesta: { total, pagina, limite, suma_total, items }.
 */
export const obtenerVentas = (filtros = {}) =>
    solicitarJson(`/api/ventas/${cadenaConsulta(filtros)}`, { mensajeError: "Error al obtener las ventas" });

/** Detalle: líneas por presentación, conceptos, pagos y vueltas. */
export const obtenerVenta = (idVenta) =>
    solicitarJson(`/api/ventas/${idVenta}`, { mensajeError: "Error al obtener la venta" });
