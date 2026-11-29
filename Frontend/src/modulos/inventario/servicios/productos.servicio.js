import { solicitarJson } from "@/compartido/servicios/clienteApi";

// Convierte el objeto del formulario a FormData (imagen + datos), omitiendo nulos
function aFormData(datos) {
    const formData = new FormData();
    Object.entries(datos).forEach(([clave, valor]) => {
        if (valor !== null && valor !== undefined) formData.append(clave, valor);
    });
    return formData;
}

// Todos los productos, incluidos los inactivos, con stock por almacén y presentación (solo personal).
export const obtenerProductos = () =>
    solicitarJson("/api/productos/sin_filtro", { mensajeError: "Error al obtener los productos" });

export const obtenerProducto = (idProducto) =>
    solicitarJson(`/api/productos/${idProducto}`, { mensajeError: "Error al obtener el producto" });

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

/**
 * Presentaciones (multipart). Reglas: id_presentacion_destino, apertura_automatica,
 * descomponer_al_recibir, permite_armar_con_sueltas. En la edición, destino 0 lo quita.
 */
export const crearPresentacion = (idProducto, datos) =>
    solicitarJson(`/api/productos/${idProducto}/presentaciones`, {
        metodo: "POST",
        cuerpo: aFormData(datos),
        mensajeError: "Error al crear la presentación",
    });

export const actualizarPresentacion = (idProducto, idPresentacion, datos) =>
    solicitarJson(`/api/productos/${idProducto}/presentaciones/${idPresentacion}`, {
        metodo: "PUT",
        cuerpo: aFormData(datos),
        mensajeError: "Error al actualizar la presentación",
    });
