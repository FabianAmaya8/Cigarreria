import { solicitarJson } from "@/compartido/servicios/clienteApi";

// Administrador y vendedor ven también los productos inactivos.
export const obtenerProductosCatalogo = (rol) =>
    solicitarJson(rol === 1 || rol === 2 ? "/api/productos/sin_filtro" : "/api/productos/", {
        mensajeError: "Error al obtener el catálogo",
    });
