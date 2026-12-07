/** Nombres legibles de los tipos de movimiento del libro mayor. */
export const TIPOS_MOVIMIENTO = {
    venta: "Venta",
    abono_deuda: "Abono de deuda",
    transferencia_deuda: "Financiación de deuda",
    pago_tercero: "Pago a tercero",
    envio_bolsillos: "Envío a bolsillos",
    movimiento_bolsillo: "Movimiento de bolsillo",
    pago_compra: "Pago de compra",
    devolucion_compra: "Devolución de compra",
    compensacion: "Compensación",
    transferencia: "Transferencia",
    ajuste: "Ajuste",
    reversion: "Reversión",
    gasto: "Gasto",
    otro: "Otro",
};

export const nombreTipoMovimiento = (tipo) => TIPOS_MOVIMIENTO[tipo] || tipo;

export const TURNOS = { manana: "Mañana", noche: "Noche" };

/** Nombre legible de un extremo ("origen" o "destino") de un movimiento. */
export const textoExtremo = (m, lado) => {
    const nombre = m[`${lado}_nombre`];
    const id = m[`${lado}_id`];
    return `${nombre || m[`${lado}_tipo`] || "—"}${id && !nombre ? ` ${id}` : ""}`;
};

/** Texto "origen → destino" de un movimiento. */
export const textoExtremos = (m) => `${textoExtremo(m, "origen")} → ${textoExtremo(m, "destino")}`;
