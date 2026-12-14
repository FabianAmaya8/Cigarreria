import { Link } from "react-router-dom";
import Etiqueta from "@/compartido/ui/Etiqueta";

/**
 * Marca de un registro creado o editado sin conexión que aún no llega al servidor
 * (PLAN_OFFLINE.md, B3). `pendiente`: el campo `_pendiente` de la vista superpuesta.
 * Lleva a la pantalla de pendientes, donde se resuelven los problemas.
 */
export default function EtiquetaPendiente({ pendiente }) {
    if (!pendiente) return null;
    const problema = pendiente.estado === "con_problemas";
    return (
        <Link to="/pendientes" title={pendiente.error || "Se enviará cuando haya conexión"} style={{ textDecoration: "none" }}>
            <Etiqueta tipo={problema ? "peligro" : "aviso"} icono={problema ? "bx bx-error" : "bx bx-cloud-upload"}>
                {problema ? "Con problemas" : "Pendiente de sincronizar"}
            </Etiqueta>
        </Link>
    );
}
