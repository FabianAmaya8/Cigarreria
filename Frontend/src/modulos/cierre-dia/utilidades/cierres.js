// Ayudas para mostrar cierres de turno (modal de resultado, historial y detalle).
import { formatMoney } from "@/compartido/utilidades/formato";

export const definido = (valor) => valor !== null && valor !== undefined;

/** Íconos de las cajas, en el mismo orden de la modal de cierre. */
export const ICONOS_CAJA = { 1: "bx bx-store", 3: "bx bx-mobile-alt", 2: "bx bx-dice-5" };
const ORDEN_CAJAS = [1, 3, 2];

export const iconoCaja = (idCaja) => ICONOS_CAJA[idCaja] || "bx bx-box";

export const ordenarCajas = (cajas = []) =>
    [...cajas].sort((a, b) => ORDEN_CAJAS.indexOf(a.id_caja) - ORDEN_CAJAS.indexOf(b.id_caja));

export const iconoTurno = (turno) => (turno === "noche" ? "bx bx-moon" : "bx bx-sun");

/** Ícono según el nombre del método (efectivo, billeteras, tarjeta, banco). */
export function iconoMetodo(nombre = "") {
    const n = nombre.toLowerCase();
    if (n.includes("efectivo")) return "bx bx-money";
    if (n.includes("nequi") || n.includes("daviplata") || n.includes("movil") || n.includes("móvil")) return "bx bx-mobile-alt";
    if (n.includes("tarjeta") || n.includes("datafono") || n.includes("datáfono") || n.includes("credito") || n.includes("crédito")) {
        return "bx bx-credit-card-front";
    }
    if (n.includes("transfer") || n.includes("banco") || n.includes("bancolombia")) return "bx bx-transfer";
    return "bx bx-wallet";
}

/**
 * Estado del conteo de efectivo de un cierre para una etiqueta:
 * cuadrado, sobra, falta, parcial o sin conteo.
 */
export function estadoConteo(cierre) {
    const efectivo = cierre?.efectivo || {};
    if (definido(efectivo.contado_total)) {
        const diferencia = Number(efectivo.diferencia || 0);
        if (diferencia === 0) return { tipo: "exito", icono: "bx bx-check-circle", texto: "Cuadrado" };
        if (diferencia > 0) return { tipo: "info", icono: "bx bx-trending-up", texto: `Sobra ${formatMoney(diferencia)}` };
        return { tipo: "peligro", icono: "bx bx-trending-down", texto: `Falta ${formatMoney(Math.abs(diferencia))}` };
    }
    const contadas = (cierre?.cajas || []).filter((c) => definido(c.efectivo_contado)).length;
    if (contadas > 0) return { tipo: "neutro", icono: "bx bx-calculator", texto: `Conteo parcial (${contadas}/3)` };
    return { tipo: "neutro", icono: "bx bx-minus-circle", texto: "Sin conteo" };
}

/** "sábado, 5 de diciembre" para un día AAAA-MM-DD. */
export function nombreDia(fechaISO) {
    if (!fechaISO) return "—";
    const texto = new Date(`${String(fechaISO).slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-CO", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "UTC",
    });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
}
