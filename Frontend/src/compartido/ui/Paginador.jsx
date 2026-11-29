import styles from "@/compartido/ui/Paginador.module.scss";

/** Pie de paginación discreto. Sirve también para paginación del servidor. */
export default function Paginador({ pagina, paginas, total, porPagina, irA, cambiarPorPagina, opciones = [12, 24, 48] }) {
    if (!total) return null;

    const desde = (pagina - 1) * porPagina + 1;
    const hasta = Math.min(total, pagina * porPagina);

    return (
        <nav className={styles.paginador} aria-label="Paginación">
            <span className={styles.resumen}>
                {desde}–{hasta} de {total}
            </span>

            <div className={styles.botones}>
                <button type="button" onClick={() => irA(pagina - 1)} disabled={pagina <= 1} aria-label="Página anterior">
                    <i className="bx bx-chevron-left" aria-hidden="true" />
                </button>
                <span aria-live="polite">
                    {pagina} / {paginas}
                </span>
                <button type="button" onClick={() => irA(pagina + 1)} disabled={pagina >= paginas} aria-label="Página siguiente">
                    <i className="bx bx-chevron-right" aria-hidden="true" />
                </button>
            </div>

            {cambiarPorPagina && (
                <select
                    value={porPagina}
                    onChange={(evento) => cambiarPorPagina(Number(evento.target.value))}
                    aria-label="Elementos por página"
                >
                    {opciones.map((cantidad) => (
                        <option key={cantidad} value={cantidad}>
                            {cantidad} por página
                        </option>
                    ))}
                </select>
            )}
        </nav>
    );
}
