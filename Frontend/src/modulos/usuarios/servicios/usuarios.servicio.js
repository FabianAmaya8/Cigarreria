import { solicitarJson } from "@/compartido/servicios/clienteApi";

export const obtenerUsuarios = () =>
    solicitarJson("/api/usuarios/", { mensajeError: "Error al obtener usuarios" });
