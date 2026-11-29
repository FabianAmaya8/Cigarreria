import styles from "@/compartido/ui/Etiqueta.module.scss";

/**
 * Etiqueta de estado.
 * tipo: "exito" (disponible, activo) · "peligro" (agotado, bajo mínimo) ·
 *       "aviso" (no vendible) · "info" (unidad base) · "neutro" (inactivo).
 */
export default function Etiqueta({ tipo = "neutro", icono, children, titulo }) {
    return (
        <span className={`${styles.etiqueta} ${styles[tipo] || ""}`} title={titulo}>
            {icono && <i className={icono} aria-hidden="true" />}
            {children}
        </span>
    );
}

/** Mensaje para listas vacías o sin resultados. */
export function EstadoVacio({ icono = "bx bx-search-alt", titulo, texto, accion }) {
    return (
        <div className={styles.vacio}>
            <i className={icono} aria-hidden="true" />
            {titulo && <h3>{titulo}</h3>}
            {texto && <p>{texto}</p>}
            {accion}
        </div>
    );
}
