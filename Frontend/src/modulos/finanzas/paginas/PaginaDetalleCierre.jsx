import { useState } from "react";
import { useParams } from "react-router-dom";
import styles from "@/modulos/finanzas/estilos/Finanzas.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import ModalAjusteCaja from "@/modulos/finanzas/componentes/ModalAjusteCaja";
import { useCajas, useCierre } from "@/modulos/finanzas/hooks/useFinanzas";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha, formatoFechaHora } from "@/compartido/utilidades/fechas";
import { TURNOS } from "@/modulos/finanzas/utilidades/finanzas.utilidades";

function Linea({ texto, valor, destacado = false }) {
    return (
        <div className={destacado ? styles.destacado : ""}>
            <span>{texto}</span>
            <span>{valor}</span>
        </div>
    );
}

/**
 * Detalle de un cierre (decisión D4): arqueo por caja, métodos de pago, efectivo
 * estimado y contado, y diferencia. La diferencia es informativa y global; si el
 * administrador decide corregirla registra un ajuste eligiendo la caja y el monto.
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

    const efectivo = cierre.efectivo || {};
    const hayDiferencia = efectivo.diferencia !== null && efectivo.diferencia !== undefined && Number(efectivo.diferencia) !== 0;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>
                        Cierre #{cierre.id_cierre} · {TURNOS[cierre.turno] || cierre.turno}
                    </h2>
                    <p>
                        {formatoFecha(cierre.fecha)} · del {formatoFechaHora(cierre.periodo_desde, "inicio")} al{" "}
                        {formatoFechaHora(cierre.periodo_hasta)}
                        {cierre.usuario_nombre ? ` · ${cierre.usuario_nombre}` : ""}
                    </p>
                </div>
                {esAdmin && (
                    <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={() => setAjustando(true)}>
                        <i className="bx bx-slider-alt" aria-hidden="true" />
                        Registrar ajuste
                    </button>
                )}
            </header>

            {hayDiferencia && (
                <p className={ui.aviso}>
                    El conteo físico difiere del efectivo estimado en <b>{formatMoney(efectivo.diferencia)}</b>. Es informativo:
                    {esAdmin ? " si decides corregirlo, registra un ajuste en la caja que corresponda." : " el administrador puede registrar un ajuste."}
                </p>
            )}

            <section className={styles.rejilla}>
                <article className={styles.bloque}>
                    <h4>Resumen</h4>
                    <Linea texto="Ventas" valor={formatMoney(cierre.total_ventas)} />
                    <Linea texto="Abonos" valor={formatMoney(cierre.total_abonos)} />
                    <Linea texto="Gastos" valor={formatMoney(cierre.total_gastos)} />
                    {cierre.cantidad_a_dejar !== null && cierre.cantidad_a_dejar !== undefined && (
                        <Linea texto="Dejado en Principal" valor={formatMoney(cierre.cantidad_a_dejar)} />
                    )}
                    <Linea texto="Enviado a bolsillos" valor={formatMoney(cierre.total_enviado_bolsillos)} destacado />
                </article>

                <article className={styles.bloque}>
                    <h4>Efectivo</h4>
                    <Linea texto="Inicial" valor={formatMoney(efectivo.efectivo_inicial)} />
                    <Linea texto="Entradas" valor={formatMoney(efectivo.entradas)} />
                    <Linea texto="Salidas" valor={formatMoney(efectivo.salidas)} />
                    <Linea texto="Estimado" valor={formatMoney(efectivo.estimado)} destacado />
                    <Linea
                        texto="Contado"
                        valor={
                            efectivo.contado_total !== null && efectivo.contado_total !== undefined
                                ? formatMoney(efectivo.contado_total)
                                : (cierre.cajas || []).some((c) => c.efectivo_contado !== null && c.efectivo_contado !== undefined)
                                  ? "Parcial (ver cada caja)"
                                  : "Sin conteo"
                        }
                    />
                    {efectivo.diferencia !== null && efectivo.diferencia !== undefined && (
                        <Linea texto="Diferencia" valor={formatMoney(efectivo.diferencia)} />
                    )}
                </article>

                <article className={styles.bloque}>
                    <h4>Métodos de pago</h4>
                    {(cierre.metodos_pago || []).length === 0 && <span className={ui.ayuda}>Sin pagos en el turno.</span>}
                    {(cierre.metodos_pago || []).map((m) => (
                        <Linea
                            key={m.id_metodo_pago}
                            texto={m.nombre}
                            valor={`${formatMoney(m.total)}${Number(m.total_vueltas) ? ` (vueltas ${formatMoney(m.total_vueltas)})` : ""}`}
                        />
                    ))}
                </article>
            </section>

            <section className={styles.rejilla}>
                {(cierre.cajas || []).map((caja) => (
                    <article key={caja.id_caja} className={styles.bloque}>
                        <h4>{caja.caja}</h4>
                        <Linea texto="Apertura" valor={formatMoney(caja.saldo_apertura)} />
                        <Linea texto="Entradas" valor={formatMoney(caja.entradas)} />
                        <Linea texto="Salidas" valor={formatMoney(caja.salidas)} />
                        <Linea texto="Saldo teórico" valor={formatMoney(caja.saldo_teorico)} destacado />
                        <Linea texto="Enviado a bolsillos" valor={formatMoney(caja.enviado_bolsillos)} />
                        <Linea texto="Continúa con" valor={formatMoney(caja.saldo_final)} destacado />
                        {caja.efectivo_contado !== null && caja.efectivo_contado !== undefined && (
                            <Linea texto="Efectivo contado" valor={formatMoney(caja.efectivo_contado)} />
                        )}
                    </article>
                ))}
            </section>

            {cierre.observaciones && <p className={ui.ayuda}>Observaciones: {cierre.observaciones}</p>}

            {ajustando && <ModalAjusteCaja cajas={cajas} idCierre={cierre.id_cierre} alCerrar={() => setAjustando(false)} />}
        </main>
    );
}
