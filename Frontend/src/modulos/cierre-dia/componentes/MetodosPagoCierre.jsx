import styles from "@/modulos/cierre-dia/estilos/ModalResultadoCierre.module.scss";
import { formatMoney } from "@/compartido/utilidades/formato";
import { iconoMetodo } from "@/modulos/cierre-dia/utilidades/cierres";

/**
 * Métodos de pago de un cierre: una tarjeta por método con su neto, la parte
 * del total que representa, lo recibido y las vueltas. Oculta los que quedaron
 * en cero.
 */
export default function MetodosPagoCierre({ metodos = [], className = "" }) {
    const visibles = metodos.filter((m) => Number(m.total) || Number(m.total_recibido) || Number(m.total_vueltas));
    const total = visibles.reduce((suma, m) => suma + Number(m.total || 0), 0);

    return (
        <section className={`${styles.metodosPago} ${className}`}>
            <header>
                <h5>
                    <i className="bx bx-credit-card" aria-hidden="true" /> Métodos de pago
                </h5>
                {visibles.length > 0 && (
                    <span>
                        Neto <strong>{formatMoney(total)}</strong>
                    </span>
                )}
            </header>

            {visibles.length === 0 ? (
                <p className={styles.sinMetodos}>Sin pagos en el turno.</p>
            ) : (
                <ul>
                    {visibles.map((m) => {
                        const neto = Number(m.total || 0);
                        const porcentaje = total > 0 ? Math.round((neto / total) * 100) : 0;
                        return (
                            <li key={m.id_metodo_pago}>
                                <span className={styles.metodoIcono}>
                                    <i className={iconoMetodo(m.nombre)} aria-hidden="true" />
                                </span>
                                <div className={styles.metodoInfo}>
                                    <div className={styles.metodoFila}>
                                        <strong>{m.nombre}</strong>
                                        <strong>{formatMoney(neto)}</strong>
                                    </div>
                                    <div className={styles.metodoBarra} aria-hidden="true">
                                        <span style={{ width: `${porcentaje}%` }} />
                                    </div>
                                    <div className={styles.metodoFila}>
                                        <small>
                                            Recibido {formatMoney(m.total_recibido)}
                                            {Number(m.total_vueltas) > 0 && <> · Vueltas −{formatMoney(m.total_vueltas)}</>}
                                        </small>
                                        <small>{porcentaje}%</small>
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
