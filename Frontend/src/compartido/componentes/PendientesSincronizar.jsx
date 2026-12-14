import { NavLink } from "react-router-dom";
import useOperacionesPendientes from "@/compartido/hooks/useOperacionesPendientes";
import styles from "@/compartido/componentes/PendientesSincronizar.module.scss";

/**
 * Contador del encabezado (PLAN_OFFLINE.md, B2): operaciones sin conexión aún no aplicadas.
 * Solo en la app instalada y solo cuando hay alguna. Abre la pantalla de pendientes.
 */
export default function PendientesSincronizar({ alNavegar }) {
    const { disponible, sinAplicar, conProblemas } = useOperacionesPendientes();
    if (!disponible || sinAplicar === 0) return null;

    const titulo = conProblemas
        ? `${conProblemas} operación(es) con problemas, ${sinAplicar} sin sincronizar`
        : `${sinAplicar} operación(es) pendiente(s) de sincronizar`;
    return (
        <NavLink
            to="/pendientes"
            className={`${styles.contador} ${conProblemas ? styles.problema : ""}`}
            title={titulo}
            aria-label={titulo}
            onClick={alNavegar}
        >
            <i className={conProblemas ? "bx bx-error" : "bx bx-cloud-upload"} aria-hidden="true" />
            <span>{sinAplicar}</span>
        </NavLink>
    );
}
