import configuracion from "@/modulos/ventas/impresion/recibo.configuracion.json";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import logo from "@/recursos/logo.png";

/**
 * Recibo de venta para impresora térmica.
 *
 * El recibo se genera a partir de los datos guardados de la venta.
 * Funciona tanto para ventas nuevas como para reimpresiones del historial.
 */

const CONCEPTOS = {
    recarga: "Recarga",
    chance: "Chance",
};

const escapar = (texto) =>
    String(texto ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

const numeroSeguro = (valor) => {
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : 0;
};

const dinero = (valor) => escapar(formatMoney(numeroSeguro(valor)));

const fila = (izquierda, derecha, clase = "") =>
    `<div class="fila ${clase}"><span>${izquierda}</span><span>${derecha}</span></div>`;

const tituloSeccion = (texto) =>
    `<div class="seccion-titulo">${escapar(texto)}</div>`;

/** HTML completo del recibo. `copia`: reimpresión desde el historial. */
export function generarHtmlRecibo(venta, { copia = false } = {}) {
    const {
        negocio = "Cigarrería JJ",
        direccion = "",
        telefono = "",
        lineas_encabezado: encabezado = [],
        mensaje_pie: pie = "¡Gracias por su compra!",
        lineas_pie: pieAdicional = [],
        ancho_papel_mm: ancho = 80,
        tamano_letra_px: letra = 12,
        
    } = configuracion;

    // ==========================
    // ENCABEZADO
    // ==========================

    const RUTA_DEL_LOGO = logo;

    const productos = (venta.detalles || [])
        .map((d) => {
            const nombre = [d.producto, d.presentacion]
                .filter(Boolean)
                .map(escapar)
                .join(" · ");

            return `
                <div class="item">
                    <div class="producto-nombre">${nombre || "Producto"}</div>
                    ${fila(
                        `${numeroSeguro(d.cantidad)} x ${dinero(d.precio_unitario)}`,
                        dinero(d.subtotal),
                    )}
                </div>
            `;
        })
        .join("");

    // ==========================
    // ADICIONALES
    // ==========================

    const adicionales = (venta.conceptos || [])
        .filter((c) => c.tipo === "adicional")
        .map(
            (c) => `
            <div class="item">
                <div class="producto-nombre">${c.descripcion || "Producto"}</div>
                ${fila(escapar(""), dinero(c.valor))}
            </div>
        `,
        )
        .join("");

    // ==========================
    // OTROS CONCEPTOS
    // ==========================

    const conceptos = (venta.conceptos || [])
        .filter((c) => c.tipo !== "adicional")
        .map((c) =>
            fila(
                escapar(CONCEPTOS[c.tipo] || c.tipo || "Concepto"),
                dinero(c.valor),
            ),
        )
        .join("");

    // ==========================
    // PAGOS
    // ==========================

    const pagos = (venta.pagos || [])
        .filter((p) => p.tipo !== "vuelto")
        .map((p) => fila(escapar(p.metodo || "Pago"), dinero(p.monto)))
        .join("");

    // ==========================
    // TOTALES
    // ==========================

    const cantidad = (venta.detalles || []).reduce(
        (suma, d) => suma + numeroSeguro(d.cantidad),
        0,
    ) + (venta.conceptos || []).filter(
        (c) => c.tipo === "adicional"
    ).length;

    const totalRecibido = venta.total_recibido ?? venta.total_pagado;

    const fecha = venta.fecha
        ? formatoFechaHora(venta.fecha)
        : "Fecha no disponible";

    const hayProductos = Boolean(productos);
    const hayAdicionales = Boolean(adicionales);
    const hayConceptos = Boolean(conceptos);
    const hayPagos = Boolean(pagos);

    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Recibo venta ${escapar(venta.id_venta)}</title>

<style>
    @page {
        size: ${ancho}mm auto;
        margin: 0;
    }

    * {
        box-sizing: border-box;
    }

    body {
        width: ${ancho}mm;
        margin: 0;
        padding: 4mm 3mm;
        font-family: "Courier New", Courier, monospace;
        font-size: ${letra}px;
        line-height: 1.3;
        color: #000;
    }

    .centro {
        text-align: center;
    }

    .negocio {
        font-size: ${letra + 4}px;
        font-weight: bold;
        overflow-wrap: anywhere;
    }

    .datos-negocio {
        margin-top: 1mm;
    }

    .copia {
        margin-top: 2mm;
        font-weight: bold;
        letter-spacing: 2px;
    }

    hr {
        border: none;
        border-top: 1px dashed #000;
        margin: 2mm 0;
    }

    .fila {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 2mm;
    }

    .fila span:first-child {
        min-width: 0;
        overflow-wrap: anywhere;
    }

    .fila span:last-child {
        flex-shrink: 0;
        white-space: nowrap;
        text-align: right;
    }

    .item {
        margin-bottom: 1.5mm;
    }

    .producto-nombre {
        font-weight: bold;
        overflow-wrap: anywhere;
        margin-bottom: 0.5mm;
    }

    .seccion-titulo {
        font-weight: bold;
        margin: 2mm 0 1.5mm;
        text-transform: uppercase;
    }

    .total {
        font-size: ${letra + 4}px;
        font-weight: bold;
        margin: 1.5mm 0;
    }

    .resumen-pagos {
        margin-top: 1mm;
    }

    .datos-pago {
        margin-top: 1mm;
    }

    .pie {
        margin-top: 3mm;
    }

    .pie-linea {
        margin-top: 1mm;
    }
    body {
        position: relative;
        isolation: isolate;
    }

    body::before {
        content: "";
        position: absolute;
        top: 0;
        width: 65mm;
        height: 100%;
        background-image: url("${RUTA_DEL_LOGO}");
        background-repeat: repeat-y;
        background-size: contain;
        opacity: 0.08;
        z-index: -1;
        pointer-events: none;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
    }
</style>
</head>

<body>

    <!-- ENCABEZADO -->

    <div class="centro">
        <img style="width: 15mm; position: absolute; top: 2mm; left: 2mm;" src=${RUTA_DEL_LOGO} />
        
        <div class="negocio">${escapar(negocio)}</div>

        ${direccion ? `<div class="datos-negocio">${escapar(direccion)}</div>` : ""}

        ${telefono ? `<div>${escapar(telefono)}</div>` : ""}

        ${encabezado
            .filter(Boolean)
            .map((linea) => `<div>${escapar(linea)}</div>`)
            .join("")}

        ${copia ? '<div class="copia">*** COPIA ***</div>' : ""}
    </div>

    <hr>

    <!-- INFORMACIÓN DE LA VENTA -->

    ${fila(`Venta #${escapar(venta.id_venta)}`, "")}

    <div>${escapar(fecha)}</div>

    <hr>

    <!-- PRODUCTOS -->

    ${hayProductos ? tituloSeccion("Productos") : ""}
    ${productos}

    <!-- ADICIONALES -->

    ${adicionales}

    <!-- RECARGAS Y CHANCE -->

    ${
        hayConceptos
            ? `
        ${hayProductos || hayAdicionales ? "<hr>" : ""}
        ${tituloSeccion("Otros conceptos")}
        ${conceptos}
    `
            : ""
    }

    <hr>

    <!-- RESUMEN DE LA VENTA -->

    ${cantidad ? fila("Productos", String(cantidad)) : ""}

    ${fila("TOTAL", dinero(venta.total), "total")}

    <hr>

    <!-- RESUMEN DE PAGOS -->

    ${hayPagos ? tituloSeccion("Detalle de pagos") : ""}

    ${pagos}

    <div class="resumen-pagos">
        ${fila("Recibido", dinero(totalRecibido))}
        ${fila("Vueltas", dinero(venta.vueltas))}
    </div>

    <hr>

    <!-- PIE DEL RECIBO -->

    <div class="centro pie">
        ${pieAdicional
            .filter(Boolean)
            .map((linea) => `<div class="pie-linea">${escapar(linea)}</div>`)
            .join("")}

        <div class="pie-linea">${escapar(pie)}</div>
    </div>

</body>
</html>`;
}

/**
 * Envía el recibo a la impresora.
 * Utiliza un iframe oculto para abrir el diálogo de impresión.
 */
export function enviarAImprimir(venta, opciones) {
    return new Promise((resolver, rechazar) => {
        const marco = document.createElement("iframe");

        marco.setAttribute("aria-hidden", "true");

        marco.style.cssText =
            "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";

        const limpiar = () => setTimeout(() => marco.remove(), 1000);

        marco.onload = () => {
            try {
                const ventana = marco.contentWindow;

                ventana.addEventListener("afterprint", limpiar, {
                    once: true,
                });

                ventana.focus();
                ventana.print();

                // Respaldo por si el navegador no emite afterprint.
                setTimeout(() => marco.remove(), 60000);

                resolver();
            } catch (error) {
                marco.remove();
                rechazar(error);
            }
        };

        marco.srcdoc = generarHtmlRecibo(venta, opciones);

        document.body.appendChild(marco);
    });
}
