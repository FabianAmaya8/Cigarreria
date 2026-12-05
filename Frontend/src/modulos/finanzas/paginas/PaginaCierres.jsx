import { useState } from "react";
import { Link } from "react-router-dom";
import styles from "@/modulos/finanzas/estilos/Finanzas.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { useCierres } from "@/modulos/finanzas/hooks/useFinanzas";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha, formatoHora, hoyNegocioISO } from "@/compartido/utilidades/fechas";
import { TURNOS } from "@/modulos/finanzas/utilidades/finanzas.utilidades";

/** Días antes de hoy (en Bogotá) como AAAA-MM-DD. */
function haceDias(dias) {
    const fecha = new Date(`${hoyNegocioISO()}T12:00:00Z`);
    fecha.setUTCDate(fecha.getUTCDate() - dias);
    return fecha.toISOString().slice(0, 10);
}

/** Historial de cierres de turno (decisión D4). Por defecto, los últimos 7 días. */
export default function PaginaCierres() {
    const [desde, setDesde] = useState(haceDias(7));
    const [hasta, setHasta] = useState(hoyNegocioISO());
    const { data: cierres = [], isLoading, error } = useCierres({ desde, hasta });

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Historial de cierres</h2>
                    <p>Toca un cierre para ver el arqueo por caja, los métodos de pago y la diferencia del conteo.</p>
                </div>
                <div className={ui.grupoBotones}>
                    <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} aria-label="Desde" title="Desde" />
                    <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" title="Hasta" />
                </div>
            </header>

            {isLoading && <Cargando />}
            {error && <MensajeError msg={error.message} />}
            {!isLoading && !error && cierres.length === 0 && <EstadoVacio icono="bx bx-archive" titulo="Sin cierres en este rango" />}

            <section className={styles.lista}>
                {cierres.map((cierre) => {
                    const diferencia = cierre.efectivo?.diferencia;
                    return (
                        <Link key={cierre.id_cierre} to={`/finanzas/cierres/${cierre.id_cierre}`} className={styles.fila}>
                            <div>
                                <strong>
                                    Cierre #{cierre.id_cierre} · {TURNOS[cierre.turno] || cierre.turno}
                                </strong>
                                <small>
                                    {formatoFecha(cierre.fecha)} · {formatoHora(cierre.periodo_hasta)}
                                    {cierre.usuario_nombre ? ` · ${cierre.usuario_nombre}` : ""}
                                </small>
                            </div>
                            <div>
                                <span>Ventas {formatMoney(cierre.total_ventas)}</span>
                                <small>
                                    Abonos {formatMoney(cierre.total_abonos)} · Gastos {formatMoney(cierre.total_gastos)}
                                </small>
                            </div>
                            <div>
                                <span>Enviado {formatMoney(cierre.total_enviado_bolsillos)}</span>
                                {diferencia !== null && diferencia !== undefined ? (
                                    <Etiqueta tipo={Number(diferencia) === 0 ? "exito" : "aviso"}>
                                        Diferencia {formatMoney(diferencia)}
                                    </Etiqueta>
                                ) : (
                                    <small>Sin conteo</small>
                                )}
                            </div>
                        </Link>
                    );
                })}
            </section>
        </main>
    );
}
