import { useSyncExternalStore } from "react";
import { obtenerEstadoConexion, suscribirConexion } from "@/compartido/servicios/estadoConexion";

/**
 * Estado de la conexión con el servidor (PLAN_OFFLINE.md, fase A3).
 * @returns {{ conectado: boolean, desde: number|null }} `desde`: cuándo se perdió la conexión.
 */
export default function useConexion() {
    return useSyncExternalStore(suscribirConexion, obtenerEstadoConexion);
}
