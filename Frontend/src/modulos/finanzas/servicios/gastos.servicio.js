import { cadenaConsulta, solicitarJson } from "@/compartido/servicios/clienteApi";

/**
 * Gastos pagados desde la caja Principal. Filtros: desde, hasta (días del
 * negocio), estado ("activo" | "anulado"), buscar, pagina, limite.
 * Respuesta: { total, pagina, limite, total_monto, por_metodo, items }.
 */
export const obtenerGastos = (filtros = {}) =>
    solicitarJson(`/api/gastos${cadenaConsulta(filtros)}`, { mensajeError: "Error al obtener los gastos" });

/** Registra un gasto (administrador y vendedor): { descripcion, monto, id_metodo, clave_operacion }. */
export const registrarGasto = (datos) =>
    solicitarJson("/api/gastos", { metodo: "POST", cuerpo: datos, mensajeError: "Error al registrar el gasto" });

/** Anula un gasto (solo administrador). Devuelve el dinero a Principal con un movimiento inverso. */
export const anularGasto = (idGasto, motivo) =>
    solicitarJson(`/api/gastos/${idGasto}/anular`, {
        metodo: "POST",
        cuerpo: { motivo },
        mensajeError: "Error al anular el gasto",
    });
