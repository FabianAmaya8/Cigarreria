import { solicitarJson } from "@/compartido/servicios/clienteApi";

// Todas las funciones lanzan ErrorApi: el texto para el usuario está en `error.message`.

// =======================
// MESAS
// =======================
export const fetchMesa = (idMesa) =>
    solicitarJson(`/api/pos/mesas/${idMesa}`, { mensajeError: "Error al obtener mesa" });

export const fetchMesasAbiertas = () =>
    solicitarJson("/api/pos/mesas", { mensajeError: "Error al listar mesas" });

// =======================
// PRODUCTOS
// =======================
export const agregarProductoMesa = (idMesa, payload) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/agregar`, {
        metodo: "POST",
        cuerpo: payload,
        mensajeError: "Error al agregar producto",
    });

export const editarProductoMesa = (idMesa, payload) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/editar`, {
        metodo: "PUT",
        cuerpo: payload,
        mensajeError: "Error al editar producto",
    });

// =======================
// RECARGA / CHANCE
// =======================
export const agregarRecarga = (idMesa, valor, descripcion) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/recarga`, {
        metodo: "POST",
        cuerpo: { valor, descripcion: descripcion || null },
        mensajeError: "Error al agregar recarga",
    });

export const agregarChance = (idMesa, valor, descripcion) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/chance`, {
        metodo: "POST",
        cuerpo: { valor, descripcion: descripcion || null },
        mensajeError: "Error al agregar chance",
    });

/** Adicional: concepto de Principal que no es producto (p. ej. botella rota). */
export const agregarAdicional = (idMesa, valor, descripcion) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/adicional`, {
        metodo: "POST",
        cuerpo: { valor, descripcion },
        mensajeError: "Error al agregar adicional",
    });

export const editarDistintoMesa = (idMesa, payload) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/editar-distinto`, {
        metodo: "PUT",
        cuerpo: payload,
        mensajeError: "Error al editar",
    });

// =======================
// CIERRE
// =======================
export const cerrarMesa = (idMesa, payload) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/cerrar`, {
        metodo: "POST",
        cuerpo: payload,
        mensajeError: "Error al cerrar la mesa",
    });

// =======================
// ESCANEO
// =======================
export { obtenerProductoPorCodigo } from "@/modulos/inventario/servicios/productos.servicio";

// =======================
// METODOS DE PAGO
// =======================
export const fetchMetodosPago = () =>
    solicitarJson("/api/pos/metodos-pago", { mensajeError: "Error al listar metodos de pago" });
