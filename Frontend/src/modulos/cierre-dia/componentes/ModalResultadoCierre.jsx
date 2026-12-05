import { LuX } from "react-icons/lu";
import styles from "@/modulos/cierre-dia/estilos/CierreDia.module.scss";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha } from "@/compartido/utilidades/fechas";

function Tarjeta({ titulo, valor }) {
    return (
        <article className={styles.summaryCard}>
            <span className={styles.summaryLabel}>{titulo}</span>
            <strong className={styles.summaryValue}>{valor}</strong>
        </article>
    );
}

export default function ModalResultadoCierre({ open, onClose, data }) {
    if (!open || !data) return null;

    const efectivo = data.efectivo || {};
    const hayConteo = efectivo.contado_total !== null && efectivo.contado_total !== undefined;

    return (
        <div className={styles.modalBackdrop} onClick={onClose}>
            <div className={styles.modal} onClick={(event) => event.stopPropagation()}>
                <header className={styles.modalHeader}>
                    <div>
                        <span className={styles.kicker}>Cierre realizado</span>
                        <h4 className={styles.modalTitle}>
                            Turno de {data.turno === "noche" ? "noche" : "mañana"} · {formatoFecha(data.fecha)}
                        </h4>
                    </div>
                    <button type="button" className={styles.modalClose} onClick={onClose}>
                        <LuX size={18} />
                    </button>
                </header>

                <div className={styles.formGrid}>
                    <Tarjeta titulo="Total ventas" valor={formatMoney(data.total_ventas)} />
                    <Tarjeta titulo="Total abonos" valor={formatMoney(data.total_abonos)} />
                    <Tarjeta titulo="Total gastos" valor={formatMoney(data.total_gastos)} />
                    {data.turno === "noche" && (
                        <>
                            <Tarjeta titulo="Enviado a bolsillos" valor={formatMoney(data.total_enviado_bolsillos)} />
                            <Tarjeta titulo="Queda en Principal" valor={formatMoney(data.cantidad_a_dejar)} />
                        </>
                    )}
                    <Tarjeta titulo="Efectivo estimado" valor={formatMoney(efectivo.estimado)} />
                    {hayConteo && (
                        <>
                            <Tarjeta titulo="Efectivo contado" valor={formatMoney(efectivo.contado_total)} />
                            <Tarjeta titulo="Diferencia (informativa)" valor={formatMoney(efectivo.diferencia)} />
                        </>
                    )}

                    {data.cajas?.map((caja) => (
                        <article key={caja.id_caja} className={styles.summaryCard}>
                            <span className={styles.summaryLabel}>{caja.caja}</span>
                            <strong className={styles.summaryValue}>{formatMoney(caja.saldo_final)}</strong>
                            <small className={styles.helperText}>
                                Apertura {formatMoney(caja.saldo_apertura)} · Entradas {formatMoney(caja.entradas)} · Salidas {formatMoney(caja.salidas)}
                                {Number(caja.enviado_bolsillos) > 0 ? ` · Enviado ${formatMoney(caja.enviado_bolsillos)}` : ""}
                                {caja.efectivo_contado !== null && caja.efectivo_contado !== undefined ? ` · Efectivo contado ${formatMoney(caja.efectivo_contado)}` : ""}
                            </small>
                        </article>
                    ))}

                    {data.metodos_pago?.map((m) => (
                        <article key={m.id_metodo_pago} className={styles.summaryCard}>
                            <span className={styles.summaryLabel}>{m.nombre}</span>
                            <strong className={styles.summaryValue}>{formatMoney(m.total)}</strong>
                            <small className={styles.helperText}>
                                Recibido {formatMoney(m.total_recibido)} · Vueltas {formatMoney(m.total_vueltas)}
                            </small>
                        </article>
                    ))}

                    {data.observaciones && (
                        <article className={styles.summaryCard}>
                            <span className={styles.summaryLabel}>Observaciones</span>
                            <small className={styles.helperText}>{data.observaciones}</small>
                        </article>
                    )}
                </div>
            </div>
        </div>
    );
}
