import ArbolNavegacion from "@/layouts/ArbolNavegacion";
import styles from "@/layouts/estilos/BarraLateral.module.scss";

/**
 * Barra lateral de escritorio (decisión G1): recogida muestra solo iconos,
 * se despliega al acercar el mouse (o al recibir el foco con el teclado) y
 * puede fijarse abierta. En móvil no se muestra: el encabezado ofrece el mismo menú.
 */
export default function BarraLateral({ fijada, alCambiarFijada }) {
    return (
        <aside className={`${styles.barra} ${fijada ? styles.fijada : ""}`} aria-label="Menú principal">
            <nav className={styles.navegacion}>
                <ArbolNavegacion />
            </nav>

            <button
                type="button"
                className={styles.botonFijar}
                onClick={() => alCambiarFijada(!fijada)}
                aria-pressed={fijada}
                title={fijada ? "Recoger el menú" : "Mantener el menú abierto"}
            >
                <i className={fijada ? "bx bxs-pin" : "bx bx-pin"} aria-hidden="true" />
                <span className={styles.texto}>{fijada ? "Recoger menú" : "Fijar menú"}</span>
            </button>
        </aside>
    );
}
