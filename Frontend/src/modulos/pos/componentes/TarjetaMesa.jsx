import { Clock, Repeat } from "lucide-react";
import styles from "@/modulos/pos/estilos/PaginaMesas.module.scss";
import { formatMoney } from "@/compartido/utilidades/formato";
import { tiempoTranscurrido } from "@/modulos/pos/utilidades/mesas";

/** Tarjeta grande de una mesa: número, apodo, estado, productos, total y tiempos. */
export default function TarjetaMesa({ mesa, seleccionada, ahora, onClick }) {
    const ocupada = Boolean(mesa.ocupada);

    return (
        <button
            type="button"
            className={`${styles.tarjeta} ${ocupada ? styles.ocupada : styles.disponible} ${seleccionada ? styles.seleccionada : ""}`}
            onClick={onClick}
            aria-pressed={seleccionada}
        >
            <span className={styles.tarjetaCabecera}>
                <span className={styles.numero}>{mesa.id_mesa}</span>
                <span className={styles.estado}>{ocupada ? "Ocupada" : "Disponible"}</span>
            </span>

            <span className={styles.apodo}>{mesa.apodo || (ocupada ? `Mesa ${mesa.id_mesa}` : "Libre")}</span>

            {ocupada ? (
                <>
                    <span className={styles.total}>{formatMoney(mesa.total)}</span>
                    <span className={styles.datos}>
                        <span>{mesa.cantidad_items} prod.</span>
                        <span>
                            <Repeat size={14} /> {mesa.cantidad_rondas || 0}
                        </span>
                    </span>
                    <span className={styles.tiempo}>
                        <Clock size={14} /> {tiempoTranscurrido(mesa.fecha_creacion, ahora)}
                    </span>
                </>
            ) : (
                <span className={styles.datos}>Toca para abrir</span>
            )}
        </button>
    );
}
