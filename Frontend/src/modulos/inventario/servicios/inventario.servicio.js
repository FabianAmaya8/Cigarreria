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

/** Apertura manual de presentaciones selladas (administrador y vendedor). */
export const abrirPresentacion = (datos) =>
    solicitarJson("/api/inventario/apertura", { metodo: "POST", cuerpo: datos, mensajeError: "Error al abrir la presentación" });

/** Consumo propio: descuenta sin venta ni caja (solo administrador). */
export const registrarConsumoPropio = (datos) =>
    solicitarJson("/api/inventario/consumo-propio", { metodo: "POST", cuerpo: datos, mensajeError: "Error al registrar el consumo propio" });

/** Ajuste manual de unidades selladas de una presentación (solo administrador). */
export const ajustarSelladas = (datos) =>
    solicitarJson("/api/inventario/selladas", { metodo: "PUT", cuerpo: datos, mensajeError: "Error al ajustar las unidades selladas" });

/** Con id_presentacion de una presentación sellada se transfieren selladas; sin ella, sueltas. */
export const transferirStock = (datos) =>
    solicitarJson("/api/inventario/transferir-stock", {
        metodo: "PUT",
        cuerpo: datos,
        mensajeError: "Error al transferir el stock",
    });
