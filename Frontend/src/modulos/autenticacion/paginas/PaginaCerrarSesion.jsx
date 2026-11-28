import { useEffect } from "react";
import { Navigate } from "react-router-dom";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";

export default function PaginaCerrarSesion() {
    const { logout } = useSesion();

    useEffect(() => {
        logout();
    }, [logout]);

    return <Navigate to="/" replace />;
}
