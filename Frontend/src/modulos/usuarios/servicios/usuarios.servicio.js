import { solicitarJson } from "@/compartido/servicios/clienteApi";

/**
 * Usuarios y clientes. El administrador ve y gestiona a todos; el vendedor solo
 * recibe y gestiona clientes (rol 3): lo valida el backend.
 */
export const obtenerUsuarios = () =>
    solicitarJson("/api/usuarios/", { mensajeError: "Error al obtener usuarios" });

/** Clientes activos (rol 3), p. ej. para asignar una deuda en el POS. */
export const obtenerClientes = () =>
    solicitarJson("/api/usuarios/?rol=3&activo=true", { mensajeError: "Error al obtener los clientes" });

export const obtenerUsuario = (idUsuario) =>
    solicitarJson(`/api/usuarios/${idUsuario}`, { mensajeError: "Error al obtener el usuario" });

/**
 * Crea un usuario. El vendedor solo crea clientes: el backend fija el rol 3 y la
 * contraseña inicial (= usuario) con cambio obligatorio en el primer ingreso.
 */
export const crearUsuario = (datos) =>
    solicitarJson("/api/usuarios/", { metodo: "POST", cuerpo: datos, mensajeError: "Error al crear el usuario" });

/** Editar o desactivar. `correo: null` quita el correo; `rol` solo lo cambia el administrador. */
export const actualizarUsuario = (idUsuario, datos) =>
    solicitarJson(`/api/usuarios/${idUsuario}`, { metodo: "PUT", cuerpo: datos, mensajeError: "Error al actualizar el usuario" });

/** Solo administrador. Sin `nueva_contrasena` la contraseña pasa a ser el usuario. */
export const restablecerContrasena = (idUsuario, datos) =>
    solicitarJson(`/api/usuarios/${idUsuario}/password`, { metodo: "PUT", cuerpo: datos, mensajeError: "Error al restablecer la contraseña" });

/** Solo administrador: registros que impiden eliminar al usuario. */
export const obtenerAsociaciones = (idUsuario) =>
    solicitarJson(`/api/usuarios/${idUsuario}/asociaciones`, { mensajeError: "Error al consultar el usuario" });

/** Solo administrador. Responde 409 si el usuario tiene registros asociados. */
export const eliminarUsuario = (idUsuario) =>
    solicitarJson(`/api/usuarios/${idUsuario}`, { metodo: "DELETE", mensajeError: "Error al eliminar el usuario" });

/** Solo administrador: las deudas del duplicado pasan al cliente real. */
export const fusionarUsuario = (idUsuario, idDestino) =>
    solicitarJson(`/api/usuarios/${idUsuario}/fusionar`, {
        metodo: "POST",
        cuerpo: { id_destino: idDestino },
        mensajeError: "Error al fusionar el usuario",
    });
