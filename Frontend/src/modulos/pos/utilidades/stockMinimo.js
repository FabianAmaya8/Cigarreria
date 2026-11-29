import { nombreUnidadBase } from "@/compartido/utilidades/presentaciones";

/**
 * Aviso de stock mínimo al vender (decisión A7). Se compara el stock total en
 * unidades base con lo que ya hay en la mesa activa (el listado de mesas no trae
 * sus productos, así que no se descuentan las demás mesas abiertas).
 * Devuelve el texto del aviso o null.
 */
export function avisoStockMinimo(producto, mesa) {
    if (!producto || !(Number(producto.stock_minimo) > 0)) return null;

    const enMesa = (mesa?.productos || [])
        .filter((linea) => linea.id_producto === producto.id_producto)
        .reduce((suma, linea) => suma + Number(linea.cantidad || 0) * Number(linea.cantidad_base || 1), 0);

    const restante = Number(producto.stock_actual || 0) - enMesa;
    if (restante > Number(producto.stock_minimo)) return null;

    const unidad = nombreUnidadBase(producto);
    return `Quedan ${Math.max(restante, 0)} ${unidad} de ${producto.nombre} (mínimo ${producto.stock_minimo})`;
}
