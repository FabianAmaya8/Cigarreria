import { formatMoney } from "@/compartido/utilidades/formato";
import styles from "@/modulos/deudas/estilos/Deudas.module.scss";

/** Cifras de una lista de deudas abiertas. */
export default function ResumenDeudas({ deudas = [] }) {
    const saldo = deudas.reduce((s, d) => s + Number(d.saldo || 0), 0);
    const original = deudas.reduce((s, d) => s + Number(d.total || 0), 0);
    const clientes = new Set(deudas.map((d) => d.id_usuario)).size;
    const abonadas = deudas.filter((d) => d.estado === "parcial").length;

    return (
        <section className={styles.resumen}>
            <article className={`${styles.cifra} ${styles.cifraPrincipal}`}>
                <i className="bx bx-wallet" aria-hidden="true" />
                <div>
                    <span>Por cobrar</span>
                    <strong>{formatMoney(saldo)}</strong>
                </div>
            </article>
            <article className={styles.cifra}>
                <i className="bx bx-receipt" aria-hidden="true" />
                <div>
                    <span>Deudas abiertas</span>
                    <strong>{deudas.length}</strong>
                </div>
            </article>
            <article className={styles.cifra}>
                <i className="bx bx-group" aria-hidden="true" />
                <div>
                    <span>Clientes</span>
                    <strong>{clientes}</strong>
                </div>
            </article>
            <article className={styles.cifra}>
                <i className="bx bx-adjust" aria-hidden="true" />
                <div>
                    <span>Con abonos</span>
                    <strong>{abonadas}</strong>
                </div>
            </article>
            <article className={styles.cifra}>
                <i className="bx bx-trending-up" aria-hidden="true" />
                <div>
                    <span>Ya abonado</span>
                    <strong>{formatMoney(original - saldo)}</strong>
                </div>
            </article>
        </section>
    );
}
