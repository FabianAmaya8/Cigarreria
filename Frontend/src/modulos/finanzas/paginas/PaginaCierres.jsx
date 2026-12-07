import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "@/modulos/finanzas/estilos/Cierres.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { useCierres } from "@/modulos/finanzas/hooks/useFinanzas";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoHora, hoyNegocioISO } from "@/compartido/utilidades/fechas";
import { TURNOS } from "@/modulos/finanzas/utilidades/finanzas.utilidades";
import { estadoConteo, iconoTurno, nombreDia } from "@/modulos/cierre-dia/utilidades/cierres";

/** Días antes de hoy (en Bogotá) como AAAA-MM-DD. */
function haceDias(dias) {
    const fecha = new Date(`${hoyNegocioISO()}T12:00:00Z`);
    fecha.setUTCDate(fecha.getUTCDate() - dias);
    return fecha.toISOString().slice(0, 10);
}

const RANGOS = [
    { clave: "hoy", texto: "Hoy", desde: () => hoyNegocioISO() },
    { clave: "7", texto: "7 días", desde: () => haceDias(7) },
    { clave: "30", texto: "30 días", desde: () => haceDias(30) },
    { clave: "mes", texto: "Este mes", desde: () => `${hoyNegocioISO().slice(0, 8)}01` },
];

const TURNOS_FILTRO = [
    { valor: "", texto: "Todos" },
    { valor: "manana", texto: "Mañana", icono: "bx bx-sun" },
    { valor: "noche", texto: "Noche", icono: "bx bx-moon" },
];

const sumar = (lista, campo) => lista.reduce((s, c) => s + Number(c[campo] || 0), 0);

/**
 * Historial de cierres de turno (decisión D4): resumen del rango, filtro por
 * turno y cierres agrupados por día, el más reciente arriba.
 */
export default function PaginaCierres() {
    const [desde, setDesde] = useState(haceDias(7));
    const [hasta, setHasta] = useState(hoyNegocioISO());
    const [turno, setTurno] = useState("");
    const { data: cierres = [], isLoading, error } = useCierres({ desde, hasta });

    const visibles = useMemo(
        () => [...cierres].filter((c) => !turno || c.turno === turno).sort((a, b) => b.id_cierre - a.id_cierre),
        [cierres, turno]
    );

    const dias = useMemo(() => {
        const grupos = new Map();
        visibles.forEach((c) => {
            const dia = String(c.fecha).slice(0, 10);
            if (!grupos.has(dia)) grupos.set(dia, []);
            grupos.get(dia).push(c);
        });
        return [...grupos.entries()];
    }, [visibles]);

    const rangoActivo = RANGOS.find((r) => r.desde() === desde && hasta === hoyNegocioISO())?.clave;
    const elegirRango = (rango) => {
        setDesde(rango.desde());
        setHasta(hoyNegocioISO());
    };

    return (
        <main className={styles.contenedor}>
            <header className={styles.encabezado}>
                <div>
                    <h2>Historial de cierres</h2>
                    <p>Toca un cierre para ver el arqueo por caja, el efectivo y los métodos de pago.</p>
                </div>
            </header>

            {/* FILTROS: rango rápido, fechas y turno, en una sola fila */}
            <div className={styles.filtros}>
                <div className={styles.segmento} role="radiogroup" aria-label="Rango">
                    {RANGOS.map((rango) => (
                        <button
                            key={rango.clave}
                            type="button"
                            role="radio"
                            aria-checked={rangoActivo === rango.clave}
                            className={rangoActivo === rango.clave ? styles.activo : undefined}
                            onClick={() => elegirRango(rango)}
                        >
                            {rango.texto}
                        </button>
                    ))}
                </div>
                <label className={styles.fecha}>
                    <span>Desde</span>
                    <input type="date" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} />
                </label>
                <label className={styles.fecha}>
                    <span>Hasta</span>
                    <input type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
                </label>
                <div className={styles.segmento} role="radiogroup" aria-label="Turno">
                    {TURNOS_FILTRO.map((t) => (
                        <button
                            key={t.valor || "todos"}
                            type="button"
                            role="radio"
                            aria-checked={turno === t.valor}
                            title={t.texto}
                            className={turno === t.valor ? styles.activo : undefined}
                            onClick={() => setTurno(t.valor)}
                        >
                            {t.icono && <i className={t.icono} aria-hidden="true" />}
                            <span className={t.icono ? styles.textoLargo : undefined}>{t.texto}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* RESUMEN DEL RANGO */}
            {!isLoading && !error && visibles.length > 0 && (
                <section className={styles.resumen}>
                    <div className={styles.cifraPrincipal}>
                        <span>Ventas</span>
                        <strong>{formatMoney(sumar(visibles, "total_ventas"))}</strong>
                    </div>
                    <div>
                        <span>Cierres</span>
                        <strong>{visibles.length}</strong>
                    </div>
                    <div>
                        <span>Abonos</span>
                        <strong>{formatMoney(sumar(visibles, "total_abonos"))}</strong>
                    </div>
                    <div>
                        <span>Gastos</span>
                        <strong>{formatMoney(sumar(visibles, "total_gastos"))}</strong>
                    </div>
                    <div>
                        <span>A bolsillos</span>
                        <strong>{formatMoney(sumar(visibles, "total_enviado_bolsillos"))}</strong>
                    </div>
                </section>
            )}

            {isLoading && <Cargando />}
            {error && <MensajeError msg={error.message} />}
            {!isLoading && !error && visibles.length === 0 && (
                <EstadoVacio icono="bx bx-archive" titulo="Sin cierres en este rango" texto="Prueba con otras fechas u otro turno." />
            )}

            {/* CIERRES POR DÍA */}
            {dias.map(([dia, lista]) => (
                <section key={dia} className={styles.dia}>
                    <header className={styles.diaCabecera}>
                        <h3>{nombreDia(dia)}</h3>
                        <span>
                            {lista.length} {lista.length === 1 ? "cierre" : "cierres"} · {formatMoney(sumar(lista, "total_ventas"))}
                        </span>
                    </header>

                    <div className={styles.lista}>
                        {lista.map((cierre) => {
                            const conteo = estadoConteo(cierre);
                            const esNoche = cierre.turno === "noche";
                            return (
                                <Link key={cierre.id_cierre} to={`/finanzas/cierres/${cierre.id_cierre}`} className={styles.tarjeta}>
                                    <span className={`${styles.turno} ${esNoche ? styles.noche : styles.manana}`}>
                                        <i className={iconoTurno(cierre.turno)} aria-hidden="true" />
                                    </span>

                                    <div className={styles.tarjetaInfo}>
                                        <div className={styles.tarjetaFila}>
                                            <strong>
                                                {TURNOS[cierre.turno] || cierre.turno} <small>#{cierre.id_cierre}</small>
                                            </strong>
                                            <strong className={styles.ventas}>{formatMoney(cierre.total_ventas)}</strong>
                                        </div>
                                        <small className={styles.meta}>
                                            {formatoHora(cierre.periodo_hasta)}
                                            {cierre.usuario_nombre ? ` · ${cierre.usuario_nombre}` : ""}
                                        </small>
                                        <div className={styles.chips}>
                                            <span>Abonos {formatMoney(cierre.total_abonos)}</span>
                                            {Number(cierre.total_gastos) > 0 && <span>Gastos {formatMoney(cierre.total_gastos)}</span>}
                                            {Number(cierre.total_enviado_bolsillos) > 0 && (
                                                <span>Bolsillos {formatMoney(cierre.total_enviado_bolsillos)}</span>
                                            )}
                                            <Etiqueta tipo={conteo.tipo} icono={conteo.icono}>
                                                {conteo.texto}
                                            </Etiqueta>
                                        </div>
                                    </div>

                                    <i className={`bx bx-chevron-right ${styles.flecha}`} aria-hidden="true" />
                                </Link>
                            );
                        })}
                    </div>
                </section>
            ))}
        </main>
    );
}
