/**
 * Exportar a CSV (decisión D8). Usa ";" como separador y BOM UTF-8 para que
 * Excel en español abra bien las columnas y las tildes.
 */
function celda(valor) {
    if (valor === null || valor === undefined) return "";
    const texto = String(valor);
    return /[";\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/** columnas: [{ titulo, valor: (fila) => any }] */
export function descargarCsv(nombreArchivo, columnas, filas) {
    const lineas = [
        columnas.map((c) => celda(c.titulo)).join(";"),
        ...filas.map((fila) => columnas.map((c) => celda(c.valor(fila))).join(";")),
    ];
    const blob = new Blob(["\uFEFF" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombreArchivo;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(url);
}
