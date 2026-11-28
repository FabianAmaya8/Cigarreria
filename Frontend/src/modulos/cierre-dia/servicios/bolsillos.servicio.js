import { solicitarJson } from "@/compartido/servicios/clienteApi";

// Barra final igual que el backend para evitar redirecciones 307 entre orígenes
export const obtenerBolsillos = () =>
    solicitarJson("/api/bolsillos/", { mensajeError: "Error al obtener bolsillos" });

export const crearBolsillo = (datos) =>
    solicitarJson("/api/bolsillos/", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error al crear bolsillo",
    });

export const actualizarBolsillo = ({ id_bolsillo, ...datos }) =>
    solicitarJson(`/api/bolsillos/${id_bolsillo}`, {
        metodo: "PUT",
        cuerpo: datos,
        mensajeError: "Error al actualizar bolsillo",
    });

export const eliminarBolsillo = (idBolsillo) =>
    solicitarJson(`/api/bolsillos/${idBolsillo}`, {
        metodo: "DELETE",
        mensajeError: "Error al eliminar bolsillo",
    });

export const moverBolsillo = (datos) =>
    solicitarJson("/api/bolsillos/movimiento", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error movimiento",
    });

export const hacerPagoBolsillo = (datos) =>
    solicitarJson("/api/bolsillos/pago", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error al registrar el pago",
    });

export const obtenerMovimientosBolsillos = (desde, hasta) =>
    solicitarJson(`/api/bolsillos/movimientos?desde=${desde}&hasta=${hasta}`, {
        mensajeError: "Error al obtener movimientos",
    });

export const obtenerTotalDisponible = () =>
    solicitarJson("/api/bolsillos/total-disponible", { mensajeError: "Error total disponible" });
