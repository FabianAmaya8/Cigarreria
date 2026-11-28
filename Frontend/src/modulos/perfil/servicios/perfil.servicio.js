import { solicitarJson } from "@/compartido/servicios/clienteApi";

export const obtenerPerfil = () =>
    solicitarJson("/api/perfil/", { mensajeError: "Error al obtener perfil" });

export const actualizarDatosPerfil = (datos) =>
    solicitarJson("/api/perfil/datos", {
        metodo: "PUT",
        cuerpo: datos,
        mensajeError: "Error al actualizar los datos personales",
    });

export const cambiarContrasena = (datos) =>
    solicitarJson("/api/perfil/password", {
        metodo: "PUT",
        cuerpo: datos,
        mensajeError: "Error al cambiar la contraseña",
    });

export function actualizarImagenPerfil(archivo) {
    const formData = new FormData();
    formData.append("imagen", archivo);
    return solicitarJson("/api/perfil/imagen", {
        metodo: "PUT",
        cuerpo: formData,
        mensajeError: "Error al subir la imagen",
    });
}

export async function obtenerImagenUsuario(idUsuario) {
    const datos = await solicitarJson(`/api/usuarios/imagen/${idUsuario}`, {
        mensajeError: "Error al obtener la imagen",
    });
    return datos?.imagen ?? null;
}
