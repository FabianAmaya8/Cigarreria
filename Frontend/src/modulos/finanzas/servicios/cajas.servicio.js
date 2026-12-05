import { cadenaConsulta, solicitarJson } from "@/compartido/servicios/clienteApi";

/** Saldos de las tres cajas y si coinciden con el libro mayor. */
export const obtenerCajas = () => solicitarJson("/api/cajas/", { mensajeError: "Error al obtener las cajas" });

/**
 * Libro mayor filtrable y paginado: id_caja, desde, hasta (días del negocio),
 * tipo, id_usuario, pagina, limite (máx. 1000). Respuesta: { total, pagina, limite, items }.
 */
export const obtenerMovimientosLibro = (filtros = {}) =>
    solicitarJson(`/api/cajas/movimientos${cadenaConsulta(filtros)}`, {
        mensajeError: "Error al obtener el libro mayor",
    });

/** Envío de Chance o Recargas a bolsillos (administrador y vendedor): { id_caja, monto, motivo?, clave_operacion }. */
export const enviarCajaABolsillos = (datos) =>
    solicitarJson("/api/cajas/envio-bolsillos", { metodo: "POST", cuerpo: datos, mensajeError: "Error al enviar a bolsillos" });

/** Ajuste explícito de saldo (solo administrador): { id_caja, monto (+/-), motivo, id_cierre? }. */
export const registrarAjusteCaja = (datos) =>
    solicitarJson("/api/cajas/ajustes", { metodo: "POST", cuerpo: datos, mensajeError: "Error al registrar el ajuste" });

/**
 * Revierte un pago a tercero o un ajuste (solo administrador). Deja el registro
 * original y su reversión en el libro mayor.
 */
export const revertirMovimiento = (idMovimiento, motivo) =>
    solicitarJson(`/api/cajas/movimientos/${idMovimiento}/revertir`, {
        metodo: "POST",
        cuerpo: { motivo },
        mensajeError: "Error al revertir el movimiento",
    });

/** Historial de cierres por rango de días del negocio. */
export const obtenerCierres = (filtros = {}) =>
    solicitarJson(`/api/bolsillos/cierres${cadenaConsulta(filtros)}`, { mensajeError: "Error al obtener los cierres" });

export const obtenerCierre = (idCierre) =>
    solicitarJson(`/api/bolsillos/cierres/${idCierre}`, { mensajeError: "Error al obtener el cierre" });

/** Recalcula el disponible de bolsillos (Redis) desde MySQL. Solo administrador. */
export const reconstruirDisponible = () =>
    solicitarJson("/api/bolsillos/total-disponible/reconstruir", {
        metodo: "POST",
        mensajeError: "Error al recalcular el disponible",
    });
