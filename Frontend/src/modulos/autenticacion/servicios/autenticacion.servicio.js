import { solicitarJson } from "@/compartido/servicios/clienteApi";

/** Login OAuth2 (x-www-form-urlencoded). Devuelve { access_token, token_type, redirect }. */
export const iniciarSesion = (identificador, contrasena) =>
    solicitarJson("/login", {
        metodo: "POST",
        cuerpo: { username: identificador, password: contrasena },
        formulario: true,
        autenticado: false,
        mensajeError: "Error en login",
    });

/** @param {FormData} formData nombre, usuario, correo, contrasena e imagen opcional */
export const registrarUsuario = (formData) =>
    solicitarJson("/register", {
        metodo: "POST",
        cuerpo: formData,
        autenticado: false,
        mensajeError: "Error en registro",
    });
