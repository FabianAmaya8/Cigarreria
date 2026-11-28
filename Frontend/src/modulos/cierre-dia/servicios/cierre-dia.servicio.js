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

export const guardarCierreDia = (datos) =>
    solicitarJson("/api/bolsillos/cierre-dia", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error al guardar cierre",
    });
