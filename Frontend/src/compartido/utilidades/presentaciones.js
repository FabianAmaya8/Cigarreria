/**
 * Utilidades de presentaciones (REGLAS.md §5).
 * El producto se muestra con TODAS sus presentaciones: precio, código, imagen
 * y existencias viven en cada presentación. La unidad base (cantidad_base = 1)
 * es la unidad mínima en la que se expresa el stock total.
 *
 * Contrato del backend (personal): cada presentación trae `existencias`
 * [{ id_almacen, nombre_almacen, cantidad }], `total_presentacion` y `disponible`;
 * el producto trae `stock_actual` (unidades base), `bajo_minimo` y `stock_por_almacen`.
 * Para el cliente cada presentación trae solo `disponible`.
 */

export const presentacionBase = (producto) =>
    (producto?.presentaciones || []).find((p) => p.es_unidad_base) ||
    (producto?.presentaciones || []).find((p) => Number(p.cantidad_base) === 1) ||
    null;

/** De menor a mayor equivalencia (unidad base primero). */
export const presentacionesOrdenadas = (producto) =>
    [...(producto?.presentaciones || [])].sort(
        (a, b) => a.cantidad_base - b.cantidad_base || a.id_presentacion - b.id_presentacion,
    );

export const esVendible = (presentacion) => Boolean(presentacion?.activo !== false && presentacion?.permite_venta !== false);

/** Imagen representativa del producto: la de la base o la primera que tenga. */
export function imagenProducto(producto) {
    const base = presentacionBase(producto);
    if (base?.imagen) return base.imagen;
    return presentacionesOrdenadas(producto).find((p) => p.imagen)?.imagen || null;
}

/** Nombre de la unidad base ("Lata", "Cigarrillo"...). */
export const nombreUnidadBase = (producto) =>
    presentacionBase(producto)?.nombre || producto?.unidad_medida || "unidades";

/** Texto corto de la equivalencia: "6 latas". */
export function textoEquivalencia(presentacion, producto) {
    if (!presentacion || presentacion.es_unidad_base) return "Unidad base";
    return `${presentacion.cantidad_base} × ${nombreUnidadBase(producto)}`;
}

/**
 * Etiquetas de estado de una presentación para el personal.
 * Devuelve [{ texto, tipo }] (tipos de <Etiqueta>).
 */
export function etiquetasPresentacion(presentacion) {
    const etiquetas = [];
    if (presentacion.es_unidad_base) etiquetas.push({ texto: "Unidad base", tipo: "info" });
    if (presentacion.activo === false) etiquetas.push({ texto: "Inactiva", tipo: "neutro" });
    if (presentacion.permite_venta === false) etiquetas.push({ texto: "No vendible", tipo: "aviso" });
    if (presentacion.permite_compra === false) etiquetas.push({ texto: "No se compra", tipo: "neutro" });
    return etiquetas;
}

/** Reglas de la presentación explicadas en lenguaje claro. */
export function reglasPresentacion(presentacion, producto) {
    const reglas = [];
    const destino = (producto?.presentaciones || []).find(
        (p) => p.id_presentacion === presentacion.id_presentacion_destino,
    );
    const nombreDestino = destino?.nombre || nombreUnidadBase(producto);
    if (presentacion.id_presentacion_destino) reglas.push(`Al abrirse se convierte en ${nombreDestino}`);
    if (presentacion.apertura_automatica) reglas.push("Se abre sola cuando faltan unidades al vender");
    if (presentacion.descomponer_al_recibir) reglas.push(`Al recibir una compra entra como ${nombreDestino}`);
    if (presentacion.permite_armar_con_sueltas) reglas.push(`Se puede vender armándola con ${nombreUnidadBase(producto)} sueltas`);
    return reglas;
}

/** Cantidad de una presentación en un almacén (o el total si no se indica almacén). */
export function cantidadEn(presentacion, idAlmacen) {
    if (idAlmacen === undefined || idAlmacen === null) return Number(presentacion?.total_presentacion || 0);
    return Number((presentacion?.existencias || []).find((e) => e.id_almacen === Number(idAlmacen))?.cantidad || 0);
}

/** Total en unidades base de un producto en un almacén (o en todos). */
export function totalBase(producto, idAlmacen) {
    if (idAlmacen === undefined || idAlmacen === null) return Number(producto?.stock_actual || 0);
    return Number((producto?.stock_por_almacen || []).find((a) => a.id_almacen === Number(idAlmacen))?.total_base || 0);
}

/**
 * Desglose del stock (decisión A6): "2 Six pack + 5 Lata = 17 Lata".
 * Solo incluye las presentaciones con existencias.
 */
export function textoDesglose(producto, idAlmacen) {
    const partes = presentacionesOrdenadas(producto)
        .slice()
        .reverse()
        .map((p) => ({ nombre: p.nombre, cantidad: cantidadEn(p, idAlmacen) }))
        .filter((parte) => parte.cantidad > 0)
        .map((parte) => `${parte.cantidad} ${parte.nombre}`);
    const total = totalBase(producto, idAlmacen);
    const unidad = nombreUnidadBase(producto);
    if (!partes.length) return `Sin existencias (0 ${unidad})`;
    if (partes.length === 1 && partes[0].endsWith(` ${unidad}`)) return partes[0];
    return `${partes.join(" + ")} = ${total} ${unidad}`;
}

/** Todos los códigos de barras del producto (cualquier presentación). */
export const codigosProducto = (producto) =>
    (producto?.presentaciones || []).map((p) => p.codigo_barras).filter(Boolean);

/** true si algún código del producto contiene (o es igual a) el texto. */
export function coincideCodigo(producto, codigo, exacto = false) {
    const buscado = String(codigo || "").trim();
    if (!buscado) return true;
    return codigosProducto(producto).some((c) => (exacto ? String(c) === buscado : String(c).includes(buscado)));
}
