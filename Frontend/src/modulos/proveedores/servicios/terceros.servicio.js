import { solicitarJson } from "@/compartido/servicios/clienteApi";

function rango({ desde, hasta } = {}) {
    const parametros = new URLSearchParams();
    if (desde) parametros.set("desde", desde);
    if (hasta) parametros.set("hasta", hasta);
    const texto = parametros.toString();
    return texto ? `?${texto}` : "";
}

/** Generado, pagado y pendiente por caja (Recargas y Chance). */
export const obtenerResumenTerceros = (filtros) =>
    solicitarJson(`/api/terceros/resumen${rango(filtros)}`, { mensajeError: "Error al obtener el resumen de terceros" });

export const obtenerPagosTerceros = (filtros) =>
    solicitarJson(`/api/terceros/pagos${rango(filtros)}`, { mensajeError: "Error al obtener los pagos a terceros" });

/** Pago a un tercero: sale de su caja; sin método de pago (REGLAS.md §10). */
export const registrarPagoTercero = (datos) =>
    solicitarJson("/api/terceros/pagos", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error al registrar el pago al tercero",
    });
