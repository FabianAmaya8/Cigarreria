import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { colaDisponible, contarPendientes } from "@/compartido/servicios/colaOperaciones";
import { confirmar } from "@/compartido/utilidades/notificaciones";

/**
 * Cierre de sesión manual. Si el usuario tiene operaciones sin conexión sin aplicar, se avisa antes
 * (PLAN_OFFLINE.md, B2): se conservan en el equipo y se envían cuando él vuelva a iniciar sesión (D2).
 */
export default function PaginaCerrarSesion() {
    const { logout, user } = useSesion();
    const navigate = useNavigate();
    const [cerrada, setCerrada] = useState(false);
    const iniciado = useRef(false);

    useEffect(() => {
        if (iniciado.current) return;
        iniciado.current = true;
        (async () => {
            const pendientes = colaDisponible() && user?.id != null ? await contarPendientes(user.id) : 0;
            if (pendientes > 0) {
                const ok = await confirmar({
                    titulo: "Hay operaciones sin sincronizar",
                    texto:
                        `Tienes ${pendientes} operación(es) hechas sin conexión que aún no llegan al servidor. ` +
                        "Se conservan en este equipo y se enviarán cuando vuelvas a iniciar sesión con tu usuario.",
                    textoConfirmar: "Cerrar sesión",
                    textoCancelar: "Volver",
                });
                if (!ok) {
                    navigate(-1);
                    return;
                }
            }
            logout();
            setCerrada(true);
        })();
    }, [logout, navigate, user]);

    return cerrada ? <Navigate to="/" replace /> : null;
}
