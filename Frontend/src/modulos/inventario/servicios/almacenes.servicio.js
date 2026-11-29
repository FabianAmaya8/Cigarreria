import { solicitarJson } from "@/compartido/servicios/clienteApi";

/** Almacenes activos: [{ id_almacen, nombre, activo }] (solo personal). */
export const obtenerAlmacenes = () =>
    solicitarJson("/api/almacenes/", { mensajeError: "Error al obtener los almacenes" });
