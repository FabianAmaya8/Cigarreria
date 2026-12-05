/** Tipos de movimiento de inventario con su etiqueta. */
export const TIPOS_MOVIMIENTO_INVENTARIO = {
    entrada: { texto: "Entrada", tipo: "exito" },
    salida: { texto: "Salida", tipo: "peligro" },
    ajuste: { texto: "Ajuste", tipo: "aviso" },
    transferencia: { texto: "Transferencia", tipo: "info" },
    apertura: { texto: "Apertura", tipo: "neutro" },
    consumo_propio: { texto: "Consumo propio", tipo: "aviso" },
};

/**
 * Tipos que puede filtrar el usuario. El vendedor no conoce el consumo propio
 * (solo administrador): ni lo ve ni puede filtrarlo.
 */
export function tiposMovimientoVisibles(esAdmin) {
    return Object.entries(TIPOS_MOVIMIENTO_INVENTARIO).filter(([valor]) => esAdmin || valor !== "consumo_propio");
}

/** "2 × Six pack (= 12 unidades)", "1 Six pack → 6 Lata" o "3 Lata". */
export function detalleCantidad(movimiento) {
    if (movimiento.tipo === "apertura") {
        return `${movimiento.cantidad_presentacion ?? 1} ${movimiento.presentacion ?? ""} → ${movimiento.cantidad_destino ?? movimiento.cantidad} ${movimiento.presentacion_destino ?? "sueltas"}`;
    }
    if (movimiento.cantidad_presentacion && movimiento.factor_conversion > 1) {
        return `${movimiento.cantidad_presentacion} × ${movimiento.presentacion} (= ${movimiento.cantidad} unidades)`;
    }
    return `${movimiento.cantidad} ${movimiento.presentacion ?? "unidades"}`;
}

/** Almacén del movimiento, o "origen → destino" en las transferencias. */
export function textoAlmacenes(movimiento) {
    if (movimiento.almacen_origen && movimiento.almacen_destino) {
        return `${movimiento.almacen_origen} → ${movimiento.almacen_destino}`;
    }
    return movimiento.almacen_destino || movimiento.almacen_origen || "—";
}
