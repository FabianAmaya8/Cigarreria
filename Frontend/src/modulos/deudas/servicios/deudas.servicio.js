import { cadenaConsulta, solicitarJson } from "@/compartido/servicios/clienteApi";

/** estado: "abiertas" (pendientes y abonadas, por defecto), "pagadas" o "todas". */
export const obtenerDeudas = (estado = "abiertas") =>
    solicitarJson(`/api/deudas/${cadenaConsulta({ estado })}`, { mensajeError: "Error al obtener las deudas" });

export const obtenerDeudasUsuario = (idUsuario, estado = "abiertas") =>
    solicitarJson(`/api/deudas/usuario/${idUsuario}${cadenaConsulta({ estado })}`, {
        mensajeError: "Error al obtener las deudas del usuario",
    });

export const obtenerDetalleDeuda = (idDeuda) =>
    solicitarJson(`/api/deudas/${idDeuda}/detalles`, {
        mensajeError: "Error al obtener el detalle de la deuda",
    });

// ⚠️ El backend no tiene POST /api/deudas/ (decisión D2 del plan: las deudas se crean al cerrar mesa en el POS).
/**
 * Abono a una deuda (REGLAS.md §9). Se envía lo que entrega la persona;
 * el backend aplica como máximo el saldo y devuelve las vueltas.
 * Las deudas se crean al cerrar una mesa del POS como deuda.
 */
export const abonarDeuda = (idDeuda, { pagos, observaciones, clave_operacion }) =>
    solicitarJson(`/api/deudas/${idDeuda}/pagar`, {
        metodo: "POST",
        cuerpo: { pagos, observaciones: observaciones || null, clave_operacion },
        mensajeError: "Error al registrar el abono",
    });
