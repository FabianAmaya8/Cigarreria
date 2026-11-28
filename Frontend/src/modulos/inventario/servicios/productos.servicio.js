import { solicitarJson } from "@/compartido/servicios/clienteApi";

// Convierte el objeto del formulario a FormData (imagen + datos), omitiendo nulos
function aFormData(datos) {
    const formData = new FormData();
    Object.entries(datos).forEach(([clave, valor]) => {
        if (valor !== null && valor !== undefined) formData.append(clave, valor);
    });
    return formData;
}

// Todos los productos, incluidos los inactivos (vista de administración)
export const obtenerProductos = () =>
    solicitarJson("/api/productos/sin_filtro", { mensajeError: "Error al obtener los productos" });

export const obtenerProductoPorCodigo = (codigo) =>
    solicitarJson(`/api/productos/codigo/${codigo}`, { mensajeError: "Producto no encontrado" });

export const crearProducto = (datos) =>
    solicitarJson("/api/productos/", {
        metodo: "POST",
        cuerpo: aFormData(datos),
        mensajeError: "Error al crear el producto",
    });

export const actualizarProducto = (id, datos) =>
    solicitarJson(`/api/productos/${id}`, {
        metodo: "PUT",
        cuerpo: aFormData(datos),
        mensajeError: "Error al actualizar el producto",
    });
