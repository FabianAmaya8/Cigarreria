import { solicitarJson } from "@/compartido/servicios/clienteApi";

// Arma "?a=1&b=2" omitiendo valores vacíos
function consulta(filtros, claves) {
    const parametros = new URLSearchParams();
    for (const clave of claves) {
        const valor = filtros?.[clave];
        if (valor !== undefined && valor !== null && valor !== "") parametros.set(clave, String(valor));
    }
    const texto = parametros.toString();
    return texto ? `?${texto}` : "";
}

// ===== Consultas =====
export const obtenerCompras = (filtros = {}) =>
    solicitarJson(`/api/compras/${consulta(filtros, ["id_proveedor", "estado_pago", "estado_recepcion"])}`, {
        mensajeError: "Error al obtener compras",
    });

export const obtenerCompra = (idCompra) =>
    solicitarJson(`/api/compras/${idCompra}`, { mensajeError: "Error al obtener compra" });

export const obtenerComprasPendientesPago = () =>
    solicitarJson("/api/compras/reportes/compras-pendientes", {
        mensajeError: "Error al obtener compras pendientes",
    });

export const obtenerHistorialPrecios = (filtros = {}) =>
    solicitarJson(
        `/api/compras/reportes/historial-precios${consulta(filtros, ["id_producto", "id_proveedor", "desde", "hasta"])}`,
        { mensajeError: "Error al obtener historial de precios" },
    );

export const obtenerCompensacionesPendientes = () =>
    solicitarJson("/api/compras/reportes/compensaciones-pendientes", {
        mensajeError: "Error al obtener compensaciones",
    });

export const obtenerLibroMayor = (filtros = {}) =>
    solicitarJson(
        `/api/compras/reportes/libro-mayor${consulta(filtros, ["desde", "hasta", "tipo_movimiento", "origen_tipo", "destino_tipo"])}`,
        { mensajeError: "Error al obtener libro mayor" },
    );

export const obtenerAlertasCompra = (idCompra) =>
    solicitarJson(`/api/compras/${idCompra}/alertas`, { mensajeError: "Error al obtener alertas" });

// ===== Operaciones =====
export const crearCompra = (datos) =>
    solicitarJson("/api/compras/", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "No se pudo crear la compra",
    });

export const actualizarCompra = (idCompra, datos) =>
    solicitarJson(`/api/compras/${idCompra}`, {
        metodo: "PUT",
        cuerpo: datos,
        mensajeError: "No se pudo actualizar la compra",
    });

export const recibirCompra = (idCompra, datos) =>
    solicitarJson(`/api/compras/${idCompra}/recepcion`, {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "No se pudo registrar la recepcion",
    });

export const registrarPagoCompra = (idCompra, datos) =>
    solicitarJson(`/api/compras/${idCompra}/pagos`, {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "No se pudo registrar el pago",
    });

/** Sube la factura (PDF o imagen) de la compra; queda en `archivo_factura`. */
export const subirFacturaCompra = (idCompra, archivo) => {
    const datos = new FormData();
    datos.append("archivo", archivo);
    return solicitarJson(`/api/compras/${idCompra}/factura`, {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error al subir la factura",
    });
};

export const anularPagoCompra = (idPagoCompra) =>
    solicitarJson(`/api/compras/pagos/${idPagoCompra}/anular`, {
        metodo: "POST",
        mensajeError: "No se pudo anular el pago",
    });

export const registrarDevolucionCompra = (idCompra, datos) =>
    solicitarJson(`/api/compras/${idCompra}/devoluciones`, {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "No se pudo registrar la devolucion",
    });

export const crearCompensacion = (datos) =>
    solicitarJson("/api/compras/compensaciones", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "No se pudo crear la compensacion",
    });

export const abonarCompensacion = (idCompensacion, monto) =>
    solicitarJson(`/api/compras/compensaciones/${idCompensacion}/abonar?monto=${monto}`, {
        metodo: "POST",
        mensajeError: "No se pudo abonar la compensacion",
    });
