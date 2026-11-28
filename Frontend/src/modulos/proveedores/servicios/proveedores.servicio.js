import { solicitarJson } from "@/compartido/servicios/clienteApi";

/** tipo: "productos" (para compras), "terceros" (Recargas y Chance) o vacío (todos). */
export function obtenerProveedores({ buscar = "", activo, tipo } = {}) {
    const parametros = new URLSearchParams();
    if (tipo) parametros.set("tipo", tipo);
    if (buscar) parametros.set("buscar", buscar);
    if (activo !== undefined && activo !== null && activo !== "") parametros.set("activo", String(activo));
    const texto = parametros.toString();
    return solicitarJson(`/api/proveedores/${texto ? `?${texto}` : ""}`, {
        mensajeError: "Error al obtener proveedores",
    });
}

export const obtenerProveedor = (idProveedor) =>
    solicitarJson(`/api/proveedores/${idProveedor}`, { mensajeError: "Error al obtener proveedor" });

export const obtenerProveedorYO = () =>
    solicitarJson("/api/proveedores/yo", { mensajeError: "No se pudo obtener el proveedor YO" });

export const obtenerProductosRelacionadosProveedor = (idProveedor) =>
    solicitarJson(`/api/proveedores/${idProveedor}/productos-relacionados`, {
        mensajeError: "No se pudieron obtener los productos relacionados",
    });

export const obtenerComprasProveedor = (idProveedor) =>
    solicitarJson(`/api/proveedores/${idProveedor}/compras`, {
        mensajeError: "No se pudieron obtener las compras del proveedor",
    });

export const obtenerHistorialPreciosProveedor = (idProveedor) =>
    solicitarJson(`/api/proveedores/${idProveedor}/historial-precios`, {
        mensajeError: "No se pudo obtener el historial de precios",
    });

export const crearProveedor = (datos) =>
    solicitarJson("/api/proveedores/", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "No se pudo crear el proveedor",
    });

export const actualizarProveedor = (idProveedor, datos) =>
    solicitarJson(`/api/proveedores/${idProveedor}`, {
        metodo: "PUT",
        cuerpo: datos,
        mensajeError: "No se pudo actualizar el proveedor",
    });
