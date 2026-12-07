import { solicitarJson } from "@/compartido/servicios/clienteApi";

// Todas las funciones lanzan ErrorApi: el texto para el usuario está en `error.message`.

// =======================
// MESAS
// =======================
export const fetchMesa = (idMesa) =>
    solicitarJson(`/api/pos/mesas/${idMesa}`, { mensajeError: "Error al obtener mesa" });

export const fetchMesasAbiertas = () =>
    solicitarJson("/api/pos/mesas", { mensajeError: "Error al listar mesas" });

/** Apodo de la mesa mientras está abierta. Vacío lo quita. */
export const asignarApodoMesa = (idMesa, apodo) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/apodo`, {
        metodo: "PUT",
        cuerpo: { apodo: apodo || null },
        mensajeError: "Error al guardar el apodo",
    });

// =======================
// RONDAS
// =======================
/**
 * Registra una ronda: { productos: [{ id_presentacion, cantidad, id_almacen }],
 * adicionales: [{ descripcion, valor_unitario, cantidad }], clave }.
 * La clave evita duplicar la ronda si la petición se reintenta.
 */
export const registrarRonda = (idMesa, payload) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/rondas`, {
        metodo: "POST",
        cuerpo: payload,
        mensajeError: "Error al registrar la ronda",
    });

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
/**
 * Abono parcial: los productos (con cantidad) y conceptos elegidos se cobran
 * como una venta y salen de la mesa. payload: { productos: [{ id_presentacion,
 * id_almacen, cantidad }], recargas, chance, adicionales (ids), pagos,
 * observaciones, clave_operacion }.
 */
export const abonarMesa = (idMesa, payload) =>
    solicitarJson(`/api/pos/mesas/${idMesa}/abonar`, {
        metodo: "POST",
        cuerpo: payload,
        mensajeError: "Error al registrar el abono",
    });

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
