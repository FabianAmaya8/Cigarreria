import { createContext, useContext, useState, useEffect, useRef } from "react";
import { jwtDecode } from "jwt-decode";
import Swal from "sweetalert2";
import { useQueryClient } from "@tanstack/react-query";
import { registrarManejadorSesion } from "@/compartido/servicios/clienteApi";


const ContextoSesion = createContext();

export const ProveedorSesion = ({ children }) => {
    const queryClient = useQueryClient();
    const [token, setToken] = useState(() => localStorage.getItem("token"));
    const [user, setUser] = useState(() => {
        try {
            return token ? jwtDecode(token) : null;
        } catch {
            return null;
        }
    });
    // Cambio obligatorio de contraseña (decisión E4): mientras sea true se muestra
    // una pantalla bloqueante que solo permite cambiarla (o cerrar sesión).
    const [cambioContrasenaRequerido, setCambioContrasenaRequerido] = useState(false);
    const [isAuthenticated, setIsAuthenticated] = useState(() => {
        if (!token) return false;
        try {
            const { exp } = jwtDecode(token);
            return Date.now() < exp * 1000;
        } catch {
            return false;
        }
    });

    const login = (newToken) => {
        try {
            const decoded = jwtDecode(newToken);
            setToken(newToken);
            setUser(decoded);
            localStorage.setItem("token", newToken);
            setIsAuthenticated(true);
        } catch (err) {
            console.error("Error decodificando token:", err);
        }
    };

    const logout = () => {
        setCambioContrasenaRequerido(false);
        setToken(null);
        setUser(null);
        localStorage.removeItem("token");
        setIsAuthenticated(false);

        // limpiar cache despues de 2 segundos
        setTimeout(() => {
            sessionStorage.clear();
            queryClient.cancelQueries();
            queryClient.clear();
        }, 1000);
    };

    // Expiración automática
    useEffect(() => {
        if (!token) {
            setIsAuthenticated(false);
            return;
        }
        const interval = setInterval(() => {
            try {
                const { exp } = jwtDecode(token);
                if (Date.now() >= exp * 1000) {
                    Swal.fire({
                        title: "Sesión expirada",
                        text: "Vuelve a iniciar sesión.",
                        icon: "warning",
                        confirmButtonText: "Aceptar",
                        confirmButtonColor: "var(--btn-primary-bg)",
                    });
                    logout();
                }
            } catch {
                logout();
            }
        }, 60000);
        return () => clearInterval(interval);
    }, [token]);

    // Respuestas del backend que afectan la sesión (ver compartido/servicios/clienteApi.js).
    // `avisoMostrado` evita varios avisos cuando fallan varias peticiones a la vez.
    const avisoMostrado = useRef(false);
    useEffect(() => {
        if (token) avisoMostrado.current = false;
    }, [token]);

    useEffect(() => {
        return registrarManejadorSesion({
            alSesionInvalida: () => {
                if (avisoMostrado.current) return;
                avisoMostrado.current = true;
                Swal.fire({
                    title: "Sesión expirada",
                    text: "Vuelve a iniciar sesión.",
                    icon: "warning",
                    confirmButtonText: "Aceptar",
                    confirmButtonColor: "var(--btn-primary-bg)",
                });
                logout();
            },
            alCambioContrasenaRequerido: () => setCambioContrasenaRequerido(true),
        });
        // logout solo usa setters estables y el queryClient
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <ContextoSesion.Provider
            value={{
                token,
                user,
                login,
                logout,
                isAuthenticated,
                cambioContrasenaRequerido,
                exigirCambioContrasena: setCambioContrasenaRequerido,
            }}
        >
            {children}
        </ContextoSesion.Provider>
    );
};

export const useSesion = () => useContext(ContextoSesion);
