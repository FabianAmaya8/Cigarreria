import { useEffect } from "react";
import { Navigate } from "react-router-dom";
import { useAuthContext } from "../../compartido/context/ContextoSesion";

export default function CerrarSesion() {
    const { logout } = useAuthContext();

    useEffect(() => {
        logout();
    }, [logout]);

    return <Navigate to="/" replace />;
}
