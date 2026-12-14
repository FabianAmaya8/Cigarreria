import { useCallback, useEffect, useState } from "react";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion.jsx";
import {
    ESTADOS,
    colaDisponible,
    esDelUsuario,
    listarOperaciones,
    suscribirCola,
} from "@/compartido/servicios/colaOperaciones";

/**
 * Operaciones sin conexión del usuario con sesión (PLAN_OFFLINE.md, fase B2).
 * `bloqueada`: pendiente que espera a otra «con problemas».
 * `deOtrosUsuarios`: operaciones de otros usuarios o de otro servidor en este equipo (se conservan
 * sin enviarse, D2).
 */
export default function useOperacionesPendientes() {
    const { user, isAuthenticated } = useSesion();
    const idUsuario = isAuthenticated ? user?.id ?? null : null;
    const disponible = colaDisponible();
    const [estado, setEstado] = useState({ operaciones: [], deOtrosUsuarios: 0, cargando: disponible });

    const recargar = useCallback(async () => {
        if (!disponible) return;
        const todas = await listarOperaciones();
        const porId = new Map(todas.map((o) => [o.id_local, o]));
        const propias = todas
            .filter((o) => esDelUsuario(o, idUsuario))
            .map((o) => ({
                ...o,
                bloqueada:
                    o.estado === ESTADOS.PENDIENTE &&
                    o.depende_de.some((d) => porId.get(d)?.estado === ESTADOS.CON_PROBLEMAS),
            }));
        setEstado({
            operaciones: propias,
            deOtrosUsuarios: todas.filter((o) => !esDelUsuario(o, idUsuario) && o.estado !== ESTADOS.APLICADA).length,
            cargando: false,
        });
    }, [disponible, idUsuario]);

    useEffect(() => {
        if (!disponible) return undefined;
        recargar();
        return suscribirCola(recargar);
    }, [disponible, recargar]);

    const { operaciones } = estado;
    const contar = (filtro) => operaciones.filter(filtro).length;
    return {
        disponible,
        ...estado,
        pendientes: contar((o) => o.estado === ESTADOS.PENDIENTE || o.estado === ESTADOS.ENVIANDO),
        conProblemas: contar((o) => o.estado === ESTADOS.CON_PROBLEMAS),
        aplicadas: contar((o) => o.estado === ESTADOS.APLICADA),
        sinAplicar: contar((o) => o.estado !== ESTADOS.APLICADA),
        recargar,
    };
}
