import { useEffect } from "react";
import { createPortal } from "react-dom";
import styles from "@/compartido/ui/Modal.module.scss";

/**
 * Ventana modal común. Se cierra con Escape, con la X o al hacer clic en el fondo
 * (salvo `bloqueado`, p. ej. mientras se guarda). Con `sinCerrar` no se puede
 * cerrar (pantallas obligatorias). El pie recibe los botones.
 * Para enviar un formulario desde el pie: `<button type="submit" form="idDelFormulario">`.
 */
export default function Modal({
    titulo,
    subtitulo,
    alCerrar,
    children,
    pie,
    ancho = "mediano",
    bloqueado = false,
    sinCerrar = false,
}) {
    const noSeCierra = bloqueado || sinCerrar;

    useEffect(() => {
        const alPresionar = (evento) => {
            if (evento.key === "Escape" && !noSeCierra) alCerrar?.();
        };
        document.addEventListener("keydown", alPresionar);
        return () => document.removeEventListener("keydown", alPresionar);
    }, [alCerrar, noSeCierra]);

    const alPresionarFondo = (evento) => {
        if (evento.target === evento.currentTarget && !noSeCierra) alCerrar?.();
    };

    return createPortal(
        <div className={styles.fondo} onMouseDown={alPresionarFondo}>
            <section className={`${styles.modal} ${styles[ancho] || ""}`} role="dialog" aria-modal="true" aria-label={titulo}>
                <header className={styles.encabezado}>
                    <div>
                        <h3>{titulo}</h3>
                        {subtitulo && <p>{subtitulo}</p>}
                    </div>
                    {!sinCerrar && (
                        <button type="button" className={styles.cerrar} onClick={alCerrar} disabled={bloqueado} aria-label="Cerrar">
                            <i className="bx bx-x" aria-hidden="true" />
                        </button>
                    )}
                </header>
                <div className={styles.cuerpo}>{children}</div>
                {pie && <footer className={styles.pie}>{pie}</footer>}
            </section>
        </div>,
        document.body,
    );
}
