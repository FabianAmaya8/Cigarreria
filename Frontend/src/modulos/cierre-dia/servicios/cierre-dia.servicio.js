import { solicitarJson } from "@/compartido/servicios/clienteApi";

/** Resumen de cajas y ventas. Sin fechas, el backend usa el día actual. */
export function obtenerCierreDia(desde, hasta) {
    const parametros = new URLSearchParams();
    if (desde) parametros.set("desde", desde);
    if (hasta) parametros.set("hasta", hasta);
    const consulta = parametros.toString();
    return solicitarJson(`/api/bolsillos/cierre-dia${consulta ? `?${consulta}` : ""}`, {
        mensajeError: "Error al obtener cierre",
    });
}

/** Vista previa del turno en curso (lo que registraría un cierre ahora). */
export const obtenerTurnoActual = () =>
    solicitarJson("/api/bolsillos/turno-actual", { mensajeError: "Error al obtener el turno actual" });

/**
 * Cierre de turno (REGLAS.md §11): { turno: "manana" | "noche", monto_envio_bolsillos,
 * efectivo_contado: { principal?, recargas?, chance? } (solo las cajas contadas) | null, observaciones }.
 */
export const guardarCierreDia = (datos) =>
    solicitarJson("/api/bolsillos/cierre-dia", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error al guardar cierre",
    });
