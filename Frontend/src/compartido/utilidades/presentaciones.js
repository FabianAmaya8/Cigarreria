/**
 * Utilidades de presentaciones (REGLAS.md §5).
 * Precio, código de barras e imagen viven en las presentaciones; la
 * presentación base (cantidad_base = 1) representa al producto.
 */

export const presentacionBase = (producto) =>
    (producto?.presentaciones || []).find((p) => p.es_unidad_base) ||
    (producto?.presentaciones || []).find((p) => Number(p.cantidad_base) === 1) ||
    null;

/**
 * Agrega al producto los datos de su presentación base (código, precio e
 * imagen) y la lista de todos sus códigos, para las vistas que muestran el
 * producto como una sola fila.
 */
export function conDatosDeBase(producto) {
    const base = presentacionBase(producto);
    return {
        ...producto,
        codigo_barras: base?.codigo_barras ?? "",
        precio_venta: base?.precio_venta ?? 0,
        imagen: base?.imagen ?? null,
        codigos: (producto?.presentaciones || []).map((p) => p.codigo_barras).filter(Boolean),
    };
}

export const conDatosDeBaseLista = (productos) => (productos || []).map(conDatosDeBase);

/** true si algún código del producto contiene (o es igual a) el texto. */
export function coincideCodigo(producto, codigo, exacto = false) {
    const buscado = String(codigo || "").trim();
    if (!buscado) return true;
    const codigos = producto.codigos || [producto.codigo_barras].filter(Boolean);
    return codigos.some((c) => (exacto ? String(c) === buscado : String(c).includes(buscado)));
}
