import { useEffect } from "react";
import { createPortal } from "react-dom";
import base from "@/modulos/cierre-dia/estilos/ModalCierre.module.scss";
import styles from "@/modulos/cierre-dia/estilos/ModalResultadoCierre.module.scss";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha, formatoFechaHora } from "@/compartido/utilidades/fechas";
import MetodosPagoCierre from "@/modulos/cierre-dia/componentes/MetodosPagoCierre";
import { definido, iconoCaja, iconoTurno, ordenarCajas } from "@/modulos/cierre-dia/utilidades/cierres";

/**
 * Resultado de un cierre recién guardado: cifras del turno, efectivo
 * (estimado, contado y diferencia informativa), cada caja con su saldo
 * final y los métodos de pago.
 */
export default function ModalResultadoCierre({ open, onClose, data }) {
    useEffect(() => {
        if (!open) return undefined;
        const alPresionar = (e) => e.key === "Escape" && onClose();
        document.addEventListener("keydown", alPresionar);
        return () => document.removeEventListener("keydown", alPresionar);
    }, [open, onClose]);

    if (!open || !data) return null;

    const esNoche = data.turno === "noche";
    const efectivo = data.efectivo || {};
    const hayConteoTotal = definido(efectivo.contado_total);
    const cajasContadas = (data.cajas || []).filter((c) => definido(c.efectivo_contado));
    const diferencia = Number(efectivo.diferencia || 0);
    const cajas = ordenarCajas(data.cajas);

    return createPortal(
        <div className={base.fondo} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <section className={base.modal} role="dialog" aria-modal="true" aria-label="Cierre realizado">
                <header className={base.cabecera}>
                    <div>
                        <span className={base.kicker}>Cierre #{data.id_cierre} realizado</span>
                        <h4>
                            <i className={iconoTurno(data.turno)} aria-hidden="true" /> Turno de {esNoche ? "noche" : "mañana"} ·{" "}
                            {formatoFecha(data.fecha)}
                        </h4>
                    </div>
                    <button type="button" className={base.cerrar} onClick={onClose} aria-label="Cerrar">
                        <i className="bx bx-x" aria-hidden="true" />
                    </button>
                </header>

                <div className={base.cuerpo}>
                    <div className={styles.exito}>
                        <span className={styles.exitoIcono}>
                            <i className="bx bx-check" aria-hidden="true" />
                        </span>
                        <div>
                            <strong>El turno quedó cerrado</strong>
                            <small>
                                {data.periodo_desde ? `Desde ${formatoFechaHora(data.periodo_desde)} ` : ""}
                                hasta {formatoFechaHora(data.periodo_hasta || data.fecha_cierre)}
                                {data.usuario_nombre ? ` · ${data.usuario_nombre}` : ""}
                            </small>
                        </div>
                    </div>

                    {/* CIFRAS DEL TURNO */}
                    <div className={base.cifras}>
                        <div className={base.cifraDestacada}>
                            <span>Ventas</span>
                            <strong>{formatMoney(data.total_ventas)}</strong>
                        </div>
                        <div>
                            <span>Abonos</span>
                            <strong>{formatMoney(data.total_abonos)}</strong>
                        </div>
                        <div>
                            <span>Gastos</span>
                            <strong className={Number(data.total_gastos) > 0 ? base.negativo : undefined}>{formatMoney(data.total_gastos)}</strong>
                        </div>
                        <div>
                            <span>Efectivo estimado</span>
                            <strong>{formatMoney(efectivo.estimado)}</strong>
                        </div>
                    </div>

                    {/* EFECTIVO Y ENVÍO */}
                    {(esNoche || hayConteoTotal || cajasContadas.length > 0) && (
                        <div className={styles.paneles}>
                            {esNoche && (
                                <article className={styles.panel}>
                                    <h5>
                                        <i className="bx bx-wallet" aria-hidden="true" /> Envío a bolsillos
                                    </h5>
                                    <dl>
                                        <div>
                                            <dt>Enviado</dt>
                                            <dd>{formatMoney(data.total_enviado_bolsillos)}</dd>
                                        </div>
                                        <div>
                                            <dt>Queda en Principal</dt>
                                            <dd>{definido(data.cantidad_a_dejar) ? formatMoney(data.cantidad_a_dejar) : "—"}</dd>
                                        </div>
                                    </dl>
                                </article>
                            )}

                            {(hayConteoTotal || cajasContadas.length > 0) && (
                                <article className={styles.panel}>
                                    <h5>
                                        <i className="bx bx-calculator" aria-hidden="true" /> Conteo de efectivo
                                    </h5>
                                    <dl>
                                        <div>
                                            <dt>Estimado</dt>
                                            <dd>{formatMoney(efectivo.estimado)}</dd>
                                        </div>
                                        {hayConteoTotal ? (
                                            <>
                                                <div>
                                                    <dt>Contado</dt>
                                                    <dd>{formatMoney(efectivo.contado_total)}</dd>
                                                </div>
                                                <div className={styles.diferencia}>
                                                    <dt>Diferencia</dt>
                                                    <dd className={diferencia > 0 ? base.positivo : diferencia < 0 ? base.negativo : undefined}>
                                                        {diferencia > 0 ? "+" : ""}
                                                        {formatMoney(diferencia)}
                                                    </dd>
                                                </div>
                                            </>
                                        ) : (
                                            <div>
                                                <dt>Contado</dt>
                                                <dd>Parcial ({cajasContadas.length} de 3 cajas)</dd>
                                            </div>
                                        )}
                                    </dl>
                                    <small>La diferencia es informativa: no cambia los saldos.</small>
                                </article>
                            )}
                        </div>
                    )}

                    {/* CAJAS */}
                    {cajas.length > 0 && (
                        <div className={base.cajas}>
                            {cajas.map((caja) => (
                                <article key={caja.id_caja} className={base.caja}>
                                    <span className={base.cajaNombre}>
                                        <i className={iconoCaja(caja.id_caja)} aria-hidden="true" /> {caja.caja}
                                    </span>
                                    <strong>{formatMoney(caja.saldo_final)}</strong>
                                    <dl>
                                        <div>
                                            <dt>Apertura</dt>
                                            <dd>{formatMoney(caja.saldo_apertura)}</dd>
                                        </div>
                                        <div>
                                            <dt>Entradas</dt>
                                            <dd className={base.positivo}>+{formatMoney(caja.entradas)}</dd>
                                        </div>
                                        <div>
                                            <dt>Salidas</dt>
                                            <dd className={base.negativo}>−{formatMoney(caja.salidas)}</dd>
                                        </div>
                                        {Number(caja.enviado_bolsillos) > 0 && (
                                            <div>
                                                <dt>A bolsillos</dt>
                                                <dd>−{formatMoney(caja.enviado_bolsillos)}</dd>
                                            </div>
                                        )}
                                    </dl>
                                    <span className={definido(caja.efectivo_contado) ? styles.contado : styles.sinContar}>
                                        {definido(caja.efectivo_contado) ? `Contado ${formatMoney(caja.efectivo_contado)}` : "Sin contar"}
                                    </span>
                                </article>
                            ))}
                        </div>
                    )}

                    {/* MÉTODOS DE PAGO */}
                    <MetodosPagoCierre metodos={data.metodos_pago} />

                    {data.observaciones && (
                        <p className={styles.observaciones}>
                            <i className="bx bx-note" aria-hidden="true" /> {data.observaciones}
                        </p>
                    )}
                </div>

                <footer className={base.pie}>
                    <button type="button" className={base.botonPrimario} onClick={onClose} autoFocus>
                        <i className="bx bx-check" aria-hidden="true" /> Listo
                    </button>
                </footer>
            </section>
        </div>,
        document.body
    );
}
