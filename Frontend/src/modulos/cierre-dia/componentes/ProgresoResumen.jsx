import styles from "@/modulos/cierre-dia/estilos/CierreDia.module.scss";
import { clampPercent } from "@/modulos/cierre-dia/utilidades/cierre-dia.utilidades";
import { formatMoney } from "@/compartido/utilidades/formato";

export default function ProgresoResumen({ totalAsignado, totalDisponible, porcentajeAsignado }) {
    return (
        <div className={styles.progressSection}>
            <div className={styles.progressTrack}>
                <div
                    className={styles.progressFill}
                    style={{ width: `${clampPercent(porcentajeAsignado)}%` }}
                />
            </div>
            <div className={styles.progressLegend}>
                <span>{formatMoney(totalAsignado)} ya repartidos</span>
                <span>{formatMoney(totalDisponible)} aún disponibles</span>
            </div>
        </div>
    );
}
