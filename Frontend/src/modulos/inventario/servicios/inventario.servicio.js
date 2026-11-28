import { solicitarJson } from "@/compartido/servicios/clienteApi";

export const obtenerInventario = () =>
    solicitarJson("/api/inventario/", { mensajeError: "Error al obtener el inventario" });

export const obtenerStockProducto = (idProducto) =>
    solicitarJson(`/api/inventario/producto/${idProducto}`, {
        mensajeError: "Error al obtener el stock del producto",
    });

export const crearInventario = (datos) =>
    solicitarJson("/api/inventario/", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error al crear el inventario",
    });

export const actualizarStock = ({ id_inventario, data }) =>
    solicitarJson(`/api/inventario/${id_inventario}`, {
        metodo: "PUT",
        cuerpo: data,
        mensajeError: "Error al actualizar el stock",
    });

export const transferirStock = (datos) =>
    solicitarJson("/api/inventario/transferir-stock", {
        metodo: "PUT",
        cuerpo: datos,
        mensajeError: "Error al transferir el stock",
    });
