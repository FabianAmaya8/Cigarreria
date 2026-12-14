import { useEffect, useState } from "react";
import { IsRestoringProvider, useQueryClient } from "@tanstack/react-query";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion.jsx";
import { esTauri } from "@/compartido/utilidades/plataforma";
import {
    borrarCacheGuardada,
    construirLlaveCache,
    precargarRecibos,
    restaurarCache,
    suscribirGuardado,
} from "@/compartido/servicios/persistenciaConsultas";

/**
 * Conserva en el dispositivo la información consultada (PLAN_OFFLINE.md, fase A2). Solo en Tauri.
 *
 * - Con sesión válida: recupera lo guardado de ese usuario y guarda los cambios siguientes.
 *   Mientras recupera, las consultas esperan (IsRestoringProvider) para no pedir de nuevo al
 *   servidor lo que ya está guardado.
 * - Sin sesión (cierre de sesión, token expirado aunque no haya conexión): borra lo guardado
 *   (decisión D1). La autenticación no cambia.
 */
export function ProveedorPersistencia({ children }) {
    const queryClient = useQueryClient();
    const { user, isAuthenticated } = useSesion();
    const idUsuario = esTauri() && isAuthenticated ? user?.id ?? null : null;
    const rol = idUsuario === null ? null : user?.rol ?? null;
    const [restaurando, setRestaurando] = useState(() => idUsuario !== null);

    useEffect(() => {
        if (!esTauri()) return undefined;

        if (idUsuario === null) {
            setRestaurando(false);
            borrarCacheGuardada();
            return undefined;
        }

        let vigente = true;
        let detenerGuardado = () => {};
        const llaveCache = construirLlaveCache(idUsuario, rol);
        setRestaurando(true);

        restaurarCache(queryClient, llaveCache).finally(() => {
            if (!vigente) return;
            detenerGuardado = suscribirGuardado(queryClient, llaveCache);
            setRestaurando(false);
            precargarRecibos(queryClient, { idUsuario, rol });
        });

        return () => {
            vigente = false;
            detenerGuardado();
        };
    }, [queryClient, idUsuario, rol]);

    return <IsRestoringProvider value={restaurando}>{children}</IsRestoringProvider>;
}
