import { useState } from "react";
import { iniciarSesion, registrarUsuario } from "@/modulos/autenticacion/servicios/autenticacion.servicio";
import Swal from "sweetalert2";
import { useNavigate } from "react-router-dom";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";

export function useAutenticacion() {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const navigate = useNavigate();

    const { login: loginContext, logout: logoutContext, token, user } = useSesion();

    const [loginForm, setLoginForm] = useState({
        identifier: "",
        password: "",
    });

    const [registerForm, setRegisterForm] = useState({
        nombre: "",
        usuario: "",
        correo: "",
        contrasena: "",
        confirmPassword: "",
        imagen: null,
        fotoPreview: null,
    });

    const handleLoginChange = (e) => {
        const { id, value } = e.target;
        setLoginForm((prev) => ({ ...prev, [id]: value }));
    };

    const handleChange = (e) => {
        const { id, value } = e.target;
        setRegisterForm((prev) => ({ ...prev, [id]: value }));
    };

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            Swal.fire({
                icon: "error",
                title: "Archivo no válido",
                text: "Solo se permiten imágenes (JPG, PNG, etc).",
            });
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            Swal.fire({
                icon: "error",
                title: "Imagen demasiado grande",
                text: "La imagen no puede superar los 5MB.",
            });
            return;
        }

        setRegisterForm((prev) => ({
            ...prev,
            imagen: file,
            fotoPreview: URL.createObjectURL(file),
        }));
    };

    // --- LOGIN ---
    const login = async (identifier, password) => {
        setLoading(true);
        setError(null);
        try {
            const data = await iniciarSesion(identifier, password);

            loginContext(data.access_token);

            Swal.fire({
                icon: "success",
                title: "Login Exitoso",
                showConfirmButton: false,
                timer: 1200,
            });

            if (data.redirect) {
                navigate(data.redirect);
            }

            return data;
        } catch (err) {
            setError(err.message);
            Swal.fire({
                icon: "error",
                title: "Error en login",
                text: err.message,
            });
            throw err;
        } finally {
            setLoading(false);
        }
    };

    // --- REGISTER ---
    const register = async () => {
        setLoading(true);
        setError(null);

        if (registerForm.contrasena !== registerForm.confirmPassword) {
            const error = "Las contraseñas no coinciden";
            setError(error);
            Swal.fire({
                icon: "error",
                title: "Error de validación",
                text: error,
            });
            setLoading(false);
            throw new Error(error);
        }

        try {
            const formData = new FormData();
            formData.append("nombre", registerForm.nombre);
            formData.append("usuario", registerForm.usuario);
            formData.append("correo", registerForm.correo);
            formData.append("contrasena", registerForm.contrasena);
            if (registerForm.imagen) {
                formData.append("imagen", registerForm.imagen);
            }

            const data = await registrarUsuario(formData);

            Swal.fire({
                icon: "success",
                title: "Registro Exitoso",
                text: "Ahora puedes iniciar sesión.",
            });

            return data;
        } catch (err) {
            setError(err.message);
            Swal.fire({
                icon: "error",
                title: "Error en el registro",
                text: err.message,
            });
            throw err;
        } finally {
            setLoading(false);
        }
    };

    return {
        login,
        register,
        token,
        user,
        loading,
        error,
        loginForm,
        handleLoginChange,
        registerForm,
        handleChange,
        handleFileChange,
    };
}
