import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CloudOff, RefreshCw, Wifi } from "lucide-react";
import useConexion from "@/compartido/hooks/useConexion";
import { comprobarConexion } from "@/compartido/servicios/estadoConexion";
import { esTauri } from "@/compartido/utilidades/plataforma";
import { formatoHora } from "@/compartido/utilidades/fechas";
import { colaDisponible } from "@/compartido/servicios/colaOperaciones";
import styles from "@/compartido/componentes/AvisoSinConexion.module.scss";

const DURACION_RECUPERADA_MS = 4000;

/** Momento de la información más reciente recibida del servidor (null si no hay ninguna). */
function ultimaActualizacion(queryClient) {
    const marcas = queryClient
        .getQueryCache()
        .getAll()
        .map((consulta) => consulta.state.dataUpdatedAt || 0);
    const maxima = Math.max(0, ...marcas);
    return maxima > 0 ? maxima : null;
}

/**
 * Aviso de conexión (PLAN_OFFLINE.md, fase A3), visible en todas las pantallas (también en el POS).
 * - Sin conexión: desde cuándo, de cuándo es la información mostrada y que las operaciones que
 *   modifican datos no están disponibles (en la app instalada, salvo proveedores y compras, que van a
 *   la cola; PLAN_OFFLINE.md, B3). Permite volver a intentar.
 * - Al recuperarla: un aviso breve mientras las pantallas se actualizan solas.
 */
export default function AvisoSinConexion() {
    const queryClient = useQueryClient();
    const { conectado, desde } = useConexion();
    const [recuperada, setRecuperada] = useState(false);
    const [reintentando, setReintentando] = useState(false);
    const estabaDesconectado = useRef(!conectado);

    useEffect(() => {
        if (!conectado) {
            estabaDesconectado.current = true;
            setRecuperada(false);
            return undefined;
        }
        if (!estabaDesconectado.current) return undefined;
        estabaDesconectado.current = false;
        setRecuperada(true);
        const temporizador = setTimeout(() => setRecuperada(false), DURACION_RECUPERADA_MS);
        return () => clearTimeout(temporizador);
    }, [conectado]);

    if (conectado && !recuperada) return null;

    if (conectado) {
        return (
            <div className={`${styles.aviso} ${styles.recuperada}`} role="status" aria-live="polite">
                <Wifi size={18} aria-hidden="true" />
                <span>Conexión recuperada. Actualizando la información…</span>
            </div>
        );
    }

    const reintentar = async () => {
        setReintentando(true);
        try {
            await comprobarConexion();
        } finally {
            setReintentando(false);
        }
    };

    const ultima = ultimaActualizacion(queryClient);
    const origen = esTauri() ? "guardada" : "cargada";

    return (
        <div className={styles.aviso} role="status" aria-live="polite">
            <CloudOff size={18} aria-hidden="true" />
            <span className={styles.texto}>
                {/* La hora termina en «a. m.»/«p. m.»: va entre paréntesis para no duplicar el punto. */}
                <strong>Sin conexión con el servidor{desde ? ` (desde las ${formatoHora(desde)})` : ""}.</strong>{" "}
                {ultima
                    ? `Se muestra la última información ${origen} (actualizada a las ${formatoHora(ultima)}); puede estar desactualizada.`
                    : "No hay información guardada para mostrar."}{" "}
                {colaDisponible()
                    ? "Puedes crear y editar proveedores y compras: se enviarán al volver la conexión. Lo demás que modifica datos no está disponible."
                    : "Las operaciones que modifican datos no están disponibles."}
            </span>
            <button type="button" className={styles.boton} onClick={reintentar} disabled={reintentando}>
                <RefreshCw size={16} aria-hidden="true" className={reintentando ? styles.girando : undefined} />
                {reintentando ? "Comprobando…" : "Reintentar"}
            </button>
        </div>
    );
}
