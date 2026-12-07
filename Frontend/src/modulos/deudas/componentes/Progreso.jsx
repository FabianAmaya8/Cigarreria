import { formatMoney } from "@/compartido/utilidades/formato";
import styles from "@/modulos/deudas/estilos/Deudas.module.scss";
import { abonado, porcentajePagado } from "@/modulos/deudas/utilidades/deudas";

/** Barra de lo pagado de una deuda. `className` permite la variante del encabezado. */
export default function Progreso({ deuda, className = "" }) {
    const porcentaje = porcentajePagado(deuda);
    return (
        <div className={`${styles.progreso} ${className}`}>
            <div role="progressbar" aria-valuenow={porcentaje} aria-valuemin={0} aria-valuemax={100} aria-label="Pagado">
                <span style={{ width: `${porcentaje}%` }} />
            </div>
            <small>
                <span>Abonado {formatMoney(abonado(deuda))}</span>
                <span>{porcentaje}%</span>
            </small>
        </div>
    );
}
