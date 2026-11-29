import { solicitarJson } from "@/compartido/servicios/clienteApi";

// Personal: todos los productos con sus presentaciones y existencias.
// Cliente: solo presentaciones activas y vendibles, con `disponible` (sin cantidades).
export const obtenerProductosCatalogo = (rol) =>
    solicitarJson(rol === 1 || rol === 2 ? "/api/productos/sin_filtro" : "/api/productos/", {
        mensajeError: "Error al obtener el catálogo",
    });
