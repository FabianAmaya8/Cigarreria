import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import styles from "@/modulos/finanzas/estilos/Cierres.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import Etiqueta from "@/compartido/ui/Etiqueta";
import ModalAjusteCaja from "@/modulos/finanzas/componentes/ModalAjusteCaja";
import MetodosPagoCierre from "@/modulos/cierre-dia/componentes/MetodosPagoCierre";
import { useCajas, useCierre } from "@/modulos/finanzas/hooks/useFinanzas";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import { TURNOS } from "@/modulos/finanzas/utilidades/finanzas.utilidades";
import { definido, estadoConteo, iconoCaja, iconoTurno, nombreDia, ordenarCajas } from "@/modulos/cierre-dia/utilidades/cierres";

/** Fila "concepto ... valor" de los paneles. */
function Fila({ texto, valor, clase }) {
    return (
        <div className={clase}>
            <dt>{texto}</dt>
            <dd>{valor}</dd>
        </div>
    );
}

/**
 * Detalle de un cierre (decisión D4): cifras del turno, arqueo por caja,
 * efectivo estimado y contado, y métodos de pago. La diferencia es informativa;
 * si el administrador decide corregirla registra un ajuste eligiendo la caja.
 */
export default function PaginaDetalleCierre() {
    const { idCierre } = useParams();
    const { user } = useSesion();
    const esAdmin = user?.rol === 1;
    const { data: cierre, isLoading, error } = useCierre(idCierre);
    const { data: cajas = [] } = useCajas();
    const [ajustando, setAjustando] = useState(false);

    if (isLoading) return <Cargando />;
    if (error) return <MensajeError msg={error.estado === 404 ? "El cierre no existe." : error.message} />;
    if (!cierre) return null;

    const esNoche = cierre.turno === "noche";
    const efectivo = cierre.efectivo || {};
    const conteo = estadoConteo(cierre);
    const diferencia = Number(efectivo.diferencia || 0);
    const hayDiferencia = definido(efectivo.diferencia) && diferencia !== 0;
    const cajasContadas = (cierre.cajas || []).filter((c) => definido(c.efectivo_contado)).length;

    return (
        <main className={styles.contenedor}>
            <Link to="/finanzas/cierres" className={styles.volver}>
                <i className="bx bx-arrow-back" aria-hidden="true" /> Historial de cierres
            </Link>

            {/* ENCABEZADO */}
            <section className={`${styles.hero} ${esNoche ? styles.heroNoche : ""}`}>
                <div className={styles.heroTitulo}>
                    <span className={styles.heroIcono}>
                        <i className={iconoTurno(cierre.turno)} aria-hidden="true" />
                    </span>
                    <div>
                        <span className={styles.kicker}>Cierre #{cierre.id_cierre}</span>
                        <h2>
                            Turno de {(TURNOS[cierre.turno] || cierre.turno).toLowerCase()} · {nombreDia(cierre.fecha)}
                        </h2>
                        <p>
                            {formatoFechaHora(cierre.periodo_desde, "Inicio")} → {formatoFechaHora(cierre.periodo_hasta)}
                            {cierre.usuario_nombre ? ` · ${cierre.usuario_nombre}` : ""}
                        </p>
                    </div>
                </div>
                <div className={styles.heroVentas}>
                    <span>Ventas del turno</span>
                    <strong>{formatMoney(cierre.total_ventas)}</strong>
                    <Etiqueta tipo={conteo.tipo} icono={conteo.icono}>
                        {conteo.texto}
                    </Etiqueta>
                </div>
            </section>

            {hayDiferencia && (
                <div className={`${styles.alerta} ${diferencia < 0 ? styles.alertaFalta : ""}`}>
                    <i className={diferencia < 0 ? "bx bx-error" : "bx bx-info-circle"} aria-hidden="true" />
                    <p>
                        El conteo físico {diferencia < 0 ? "quedó por debajo" : "quedó por encima"} del efectivo estimado en{" "}
                        <b>{formatMoney(Math.abs(diferencia))}</b>. Es informativo:
                        {esAdmin ? " si decides corregirlo, registra un ajuste en la caja que corresponda." : " el administrador puede registrar un ajuste."}
                    </p>
                    {esAdmin && (
                        <button type="button" onClick={() => setAjustando(true)}>
                            <i className="bx bx-slider-alt" aria-hidden="true" /> Ajustar
                        </button>
                    )}
                </div>
            )}

            {/* CIFRAS */}
            <section className={styles.resumen}>
                <div>
                    <span>Abonos</span>
                    <strong>{formatMoney(cierre.total_abonos)}</strong>
                </div>
                <div>
                    <span>Gastos</span>
                    <strong className={Number(cierre.total_gastos) > 0 ? styles.negativo : undefined}>{formatMoney(cierre.total_gastos)}</strong>
                </div>
                <div>
                    <span>Enviado a bolsillos</span>
                    <strong>{formatMoney(cierre.total_enviado_bolsillos)}</strong>
                </div>
                <div>
                    <span>Dejado en Principal</span>
                    <strong>{definido(cierre.cantidad_a_dejar) ? formatMoney(cierre.cantidad_a_dejar) : "—"}</strong>
                </div>
            </section>

            <div className={styles.columnas}>
                {/* CAJAS */}
                <section className={styles.cajas}>
                    {ordenarCajas(cierre.cajas).map((caja) => (
                        <article key={caja.id_caja} className={styles.caja}>
                            <header>
                                <span className={styles.cajaNombre}>
                                    <i className={iconoCaja(caja.id_caja)} aria-hidden="true" /> {caja.caja}
                                </span>
                                <span className={definido(caja.efectivo_contado) ? styles.contado : styles.sinContar}>
                                    {definido(caja.efectivo_contado) ? `Contado ${formatMoney(caja.efectivo_contado)}` : "Sin contar"}
                                </span>
                            </header>
                            <div className={styles.cajaSaldo}>
                                <span>Continúa con</span>
                                <strong>{formatMoney(caja.saldo_final)}</strong>
                            </div>
                            <dl>
                                <Fila texto="Apertura" valor={formatMoney(caja.saldo_apertura)} />
                                <Fila texto="Entradas" valor={`+${formatMoney(caja.entradas)}`} clase={styles.positivo} />
                                <Fila texto="Salidas" valor={`−${formatMoney(caja.salidas)}`} clase={styles.negativo} />
                                <Fila texto="Saldo teórico" valor={formatMoney(caja.saldo_teorico)} clase={styles.total} />
                                {Number(caja.enviado_bolsillos) > 0 && (
                                    <Fila texto="Enviado a bolsillos" valor={`−${formatMoney(caja.enviado_bolsillos)}`} />
                                )}
                            </dl>
                        </article>
                    ))}
                </section>

                <aside className={styles.lateral}>
                    {/* EFECTIVO */}
                    <section className={styles.panel}>
                        <h3>
                            <i className="bx bx-money" aria-hidden="true" /> Efectivo
                        </h3>
                        <dl>
                            <Fila texto="Inicial" valor={formatMoney(efectivo.efectivo_inicial)} />
                            <Fila texto="Entradas" valor={`+${formatMoney(efectivo.entradas)}`} clase={styles.positivo} />
                            <Fila texto="Salidas" valor={`−${formatMoney(efectivo.salidas)}`} clase={styles.negativo} />
                            <Fila texto="Estimado" valor={formatMoney(efectivo.estimado)} clase={styles.total} />
                            <Fila
                                texto="Contado"
                                valor={
                                    definido(efectivo.contado_total)
                                        ? formatMoney(efectivo.contado_total)
                                        : cajasContadas > 0
                                          ? `Parcial (${cajasContadas}/3)`
                                          : "Sin conteo"
                                }
                            />
                            {definido(efectivo.diferencia) && (
                                <Fila
                                    texto="Diferencia"
                                    valor={`${diferencia > 0 ? "+" : ""}${formatMoney(diferencia)}`}
                                    clase={`${styles.total} ${diferencia > 0 ? styles.positivo : diferencia < 0 ? styles.negativo : ""}`}
                                />
                            )}
                        </dl>
                        <small>La diferencia es informativa: no cambia los saldos.</small>
                    </section>

                    <MetodosPagoCierre metodos={cierre.metodos_pago} />

                    {cierre.observaciones && (
                        <p className={styles.observaciones}>
                            <i className="bx bx-note" aria-hidden="true" /> {cierre.observaciones}
                        </p>
                    )}

                    {esAdmin && !hayDiferencia && (
                        <button type="button" className={styles.botonAjuste} onClick={() => setAjustando(true)}>
                            <i className="bx bx-slider-alt" aria-hidden="true" /> Registrar ajuste
                        </button>
                    )}
                </aside>
            </div>

            {ajustando && <ModalAjusteCaja cajas={cajas} idCierre={cierre.id_cierre} alCerrar={() => setAjustando(false)} />}
        </main>
    );
}
