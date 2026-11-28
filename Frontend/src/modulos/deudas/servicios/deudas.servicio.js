import { solicitarJson } from "@/compartido/servicios/clienteApi";

export const obtenerDeudas = () =>
    solicitarJson("/api/deudas/", { mensajeError: "Error al obtener las deudas" });

export const obtenerDeudasUsuario = (idUsuario) =>
    solicitarJson(`/api/deudas/usuario/${idUsuario}`, {
        mensajeError: "Error al obtener las deudas del usuario",
    });

export const obtenerDetalleDeuda = (idDeuda) =>
    solicitarJson(`/api/deudas/${idDeuda}/detalles`, {
        mensajeError: "Error al obtener el detalle de la deuda",
    });

// ⚠️ El backend no tiene POST /api/deudas/ (decisión D2 del plan: las deudas se crean al cerrar mesa en el POS).
export const crearDeuda = (deuda) =>
    solicitarJson("/api/deudas/", {
        metodo: "POST",
        cuerpo: deuda,
        mensajeError: "Error al crear deuda",
    });
