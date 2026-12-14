import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion.jsx";
import { esTauri } from "@/compartido/utilidades/plataforma";
import {
    iniciarSincronizacion,
    sincronizacionActiva,
    suscribirSincronizacion,
} from "@/compartido/servicios/sincronizacion.servicio";

/**
 * Mantiene abierta la actualización en tiempo real mientras hay sesión iniciada
 * (PLAN_OFFLINE.md, fase A4). Se reinicia al cambiar de usuario y se detiene al cerrar sesión.
 */
export default function useSincronizacion() {
    const queryClient = useQueryClient();
    const { user, isAuthenticated } = useSesion();
    const idUsuario = isAuthenticated ? user?.id ?? null : null;

    useEffect(() => {
        if (idUsuario === null) return undefined;
        // En Tauri la información recuperada del dispositivo puede ser antigua.
        return iniciarSincronizacion(queryClient, { invalidarAlIniciar: esTauri() });
    }, [queryClient, idUsuario]);
}

/** true mientras el canal en tiempo real está abierto. */
export function useSincronizacionActiva() {
    return useSyncExternalStore(suscribirSincronizacion, sincronizacionActiva);
}
