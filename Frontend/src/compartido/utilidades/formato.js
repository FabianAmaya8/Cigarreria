/**
 * Formato de dinero único de la app (pesos colombianos).
 * Los montos llegan del backend como número o como texto decimal ("12000.00").
 * Las fechas están en `compartido/utilidades/fechas.js`.
 */
const formatoPesos = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
});

export function formatMoney(valor) {
    const numero = Number(valor);
    return formatoPesos.format(Number.isFinite(numero) ? numero : 0);
}
