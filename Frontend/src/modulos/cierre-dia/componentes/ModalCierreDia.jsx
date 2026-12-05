import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LuX } from "react-icons/lu";
import styles from "@/modulos/cierre-dia/estilos/ModalCierre.module.scss";
import { formatMoney } from "@/compartido/utilidades/formato";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerTurnoActual } from "@/modulos/cierre-dia/servicios/cierre-dia.servicio";

/** Cajas del cierre: clave del conteo, id e ícono. */
const CAJAS = [
    { clave: "principal", id: 1, nombre: "Principal", icono: "bx bx-store" },
    { clave: "recargas", id: 3, nombre: "Recargas", icono: "bx bx-mobile-alt" },
    { clave: "chance", id: 2, nombre: "Chance", icono: "bx bx-dice-5" },
];
const CONTEO_VACIO = { principal: "", recargas: "", chance: "" };
const TURNOS = [
    { valor: "manana", texto: "Mañana", icono: "bx bx-sun" },
    { valor: "noche", texto: "Noche", icono: "bx bx-moon" },
];

/**
 * Cierre de turno de las tres cajas (REGLAS.md §11).
 * - Ambos turnos: conteo físico opcional por caja (p. ej. Recargas y Chance
 *   en la mañana, dejando Principal sin contar). Informativo: no cambia saldos.
 *   El total contado y la diferencia global solo existen si se cuentan las tres.
 * - Noche: además, envío opcional desde Principal a bolsillos.
 */
export default function ModalCierreDia({ open, onClose, onSubmit, isSubmitting }) {
    const turnoQuery = useQuery({
        queryKey: [...llaves.cierreDia.todos, "turno-actual"],
        queryFn: obtenerTurnoActual,
        enabled: open,
        staleTime: 0,
    });
    const turnoActual = turnoQuery.data;

    const [turno, setTurno] = useState("manana");
    // Decisión D3: se escribe cuánto se deja en Principal; el envío a bolsillos se calcula.
    const [dejar, setDejar] = useState("");
    const [contar, setContar] = useState(false);
    const [conteo, setConteo] = useState(CONTEO_VACIO);
    const [verMetodos, setVerMetodos] = useState(false);
    const [observaciones, setObservaciones] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        if (!open) {
            setDejar("");
            setContar(false);
            setConteo(CONTEO_VACIO);
            setVerMetodos(false);
            setObservaciones("");
            setError("");
        }
    }, [open]);

    // Sugerir el turno siguiente al último cierre.
    useEffect(() => {
        if (open && turnoActual) {
            setTurno(turnoActual.turno_ultimo_cierre === "manana" ? "noche" : "manana");
        }
    }, [open, turnoActual]);

    useEffect(() => {
        if (!open) return undefined;
        const alPresionar = (e) => e.key === "Escape" && !isSubmitting && onClose();
        document.addEventListener("keydown", alPresionar);
        return () => document.removeEventListener("keydown", alPresionar);
    }, [open, isSubmitting, onClose]);

    const cajaDe = (id) => turnoActual?.cajas?.find((c) => c.id_caja === id);
    const saldoPrincipal = Number(cajaDe(1)?.saldo_teorico || 0);
    const esNoche = turno === "noche";
    const envio = esNoche && dejar !== "" ? Math.max(0, saldoPrincipal - Number(dejar)) : 0;

    const contadas = CAJAS.filter((c) => conteo[c.clave] !== "");
    const conteoCompleto = contadas.length === CAJAS.length;
    const totalContado = contadas.reduce((suma, c) => suma + Number(conteo[c.clave] || 0), 0);
    const estimado = Number(turnoActual?.efectivo?.estimado || 0);

    async function handleSubmit(event) {
        event.preventDefault();
        setError("");

        if (esNoche && dejar !== "" && (Number.isNaN(Number(dejar)) || Number(dejar) < 0)) {
            setError("La cantidad a dejar en Principal debe ser mayor o igual a cero.");
            return;
        }
        if (esNoche && dejar !== "" && Number(dejar) > saldoPrincipal) {
            setError("No puedes dejar más de lo que hay en Principal; deja el campo vacío si no envías nada.");
            return;
        }

        let efectivoContado = null;
        if (contar) {
            if (contadas.length === 0) {
                setError("Escribe el efectivo de al menos una caja, o desactiva el conteo.");
                return;
            }
            if (contadas.some((c) => Number.isNaN(Number(conteo[c.clave])) || Number(conteo[c.clave]) < 0)) {
                setError("El efectivo contado no puede ser negativo.");
                return;
            }
            // Las cajas sin contar no se envían.
            efectivoContado = Object.fromEntries(contadas.map((c) => [c.clave, Number(conteo[c.clave])]));
        }

        try {
            await onSubmit({
                turno,
                monto_envio_bolsillos: envio,
                efectivo_contado: efectivoContado,
                observaciones: observaciones.trim() || null,
            });
        } catch (submissionError) {
            setError(submissionError?.message || "No se pudo realizar el cierre.");
        }
    }

    if (!open) return null;

    return (
        <div className={styles.fondo} onClick={() => !isSubmitting && onClose()}>
            <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="tituloCierre" onClick={(e) => e.stopPropagation()}>
                <header className={styles.cabecera}>
                    <div>
                        <span className={styles.kicker}>Realizar cierre</span>
                        <h4 id="tituloCierre">Cierre de turno</h4>
                    </div>
                    <button type="button" className={styles.cerrar} onClick={onClose} disabled={isSubmitting} aria-label="Cerrar">
                        <LuX size={20} />
                    </button>
                </header>

                <form className={styles.cuerpo} onSubmit={handleSubmit} id="formularioCierre">
                    {/* TURNO */}
                    <div className={styles.turnos} role="radiogroup" aria-label="Turno">
                        {TURNOS.map((t) => (
                            <button
                                key={t.valor}
                                type="button"
                                role="radio"
                                aria-checked={turno === t.valor}
                                className={turno === t.valor ? styles.turnoActivo : undefined}
                                onClick={() => setTurno(t.valor)}
                                disabled={isSubmitting}
                            >
                                <i className={t.icono} aria-hidden="true" />
                                {t.texto}
                            </button>
                        ))}
                    </div>
                    <p className={styles.ayuda}>
                        {esNoche
                            ? "Puedes enviar dinero de Principal a bolsillos y contar el efectivo de las cajas."
                            : "Los saldos continúan en el turno de noche. Puedes contar el efectivo de las cajas que quieras."}
                    </p>

                    {turnoQuery.isLoading && <p className={styles.ayuda}>Calculando el turno actual...</p>}
                    {turnoQuery.error && <p className={styles.alerta}>{turnoQuery.error.message}</p>}

                    {turnoActual && (
                        <>
                            {/* SALDOS POR CAJA */}
                            <section className={styles.cajas}>
                                {CAJAS.map((c) => {
                                    const caja = cajaDe(c.id);
                                    if (!caja) return null;
                                    return (
                                        <article key={c.id} className={styles.caja}>
                                            <span className={styles.cajaNombre}>
                                                <i className={c.icono} aria-hidden="true" />
                                                {caja.caja}
                                            </span>
                                            <strong>{formatMoney(caja.saldo_teorico)}</strong>
                                            <dl>
                                                <div>
                                                    <dt>Apertura</dt>
                                                    <dd>{formatMoney(caja.saldo_apertura)}</dd>
                                                </div>
                                                <div>
                                                    <dt>Entradas</dt>
                                                    <dd className={styles.positivo}>+{formatMoney(caja.entradas)}</dd>
                                                </div>
                                                <div>
                                                    <dt>Salidas</dt>
                                                    <dd className={styles.negativo}>−{formatMoney(caja.salidas)}</dd>
                                                </div>
                                            </dl>
                                        </article>
                                    );
                                })}
                            </section>

                            {/* CIFRAS DEL TURNO */}
                            <section className={styles.cifras}>
                                <div>
                                    <span>Ventas</span>
                                    <strong>{formatMoney(turnoActual.total_ventas)}</strong>
                                </div>
                                <div>
                                    <span>Abonos</span>
                                    <strong>{formatMoney(turnoActual.total_abonos)}</strong>
                                </div>
                                <div>
                                    <span>Gastos</span>
                                    <strong>{formatMoney(turnoActual.total_gastos)}</strong>
                                    {Number(turnoActual.efectivo.gastos) > 0 && <small>{formatMoney(turnoActual.efectivo.gastos)} en efectivo</small>}
                                </div>
                                <div className={styles.cifraDestacada}>
                                    <span>Efectivo estimado</span>
                                    <strong>{formatMoney(turnoActual.efectivo.estimado)}</strong>
                                </div>
                            </section>

                            {turnoActual.metodos_pago.length > 0 && (
                                <section className={styles.metodos}>
                                    <button type="button" onClick={() => setVerMetodos((v) => !v)} aria-expanded={verMetodos}>
                                        <i className={`bx ${verMetodos ? "bx-chevron-up" : "bx-chevron-down"}`} aria-hidden="true" />
                                        Métodos de pago del turno
                                    </button>
                                    {verMetodos && (
                                        <table>
                                            <thead>
                                                <tr>
                                                    <th>Método</th>
                                                    <th>Recibido</th>
                                                    <th>Vueltas</th>
                                                    <th>Neto</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {turnoActual.metodos_pago.map((m) => (
                                                    <tr key={m.id_metodo_pago}>
                                                        <td>{m.nombre}</td>
                                                        <td>{formatMoney(m.total_recibido)}</td>
                                                        <td>{formatMoney(m.total_vueltas)}</td>
                                                        <td>
                                                            <b>{formatMoney(m.total)}</b>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    )}
                                </section>
                            )}
                        </>
                    )}

                    {/* ENVÍO A BOLSILLOS (NOCHE) */}
                    {esNoche && (
                        <section className={styles.seccion}>
                            <h5>
                                <i className="bx bx-wallet" aria-hidden="true" /> Envío a bolsillos
                            </h5>
                            <label className={styles.campo}>
                                <span>Cantidad a dejar en Principal</span>
                                <input
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    step="0.01"
                                    value={dejar}
                                    onChange={(e) => setDejar(e.target.value)}
                                    placeholder="Vacío: no se envía nada"
                                    disabled={isSubmitting}
                                />
                            </label>
                            <div className={styles.envio}>
                                <span>
                                    Principal tiene <b>{formatMoney(saldoPrincipal)}</b>
                                </span>
                                <span>
                                    Se envía a bolsillos <strong>{formatMoney(envio)}</strong>
                                </span>
                            </div>
                        </section>
                    )}

                    {/* CONTEO FÍSICO */}
                    <section className={styles.seccion}>
                        <label className={styles.interruptor}>
                            <input type="checkbox" checked={contar} onChange={(e) => setContar(e.target.checked)} disabled={isSubmitting} />
                            <span>
                                <b>Contar efectivo de las cajas</b>
                                <small>Opcional. Cuenta solo las cajas que quieras; deja vacía la que no cuentes.</small>
                            </span>
                        </label>

                        {contar && (
                            <>
                                <div className={styles.conteo}>
                                    {CAJAS.map((c) => (
                                        <label key={c.clave} className={styles.campoConteo}>
                                            <span>
                                                <i className={c.icono} aria-hidden="true" />
                                                {c.nombre}
                                                {conteo[c.clave] === "" && <em>Sin contar</em>}
                                            </span>
                                            <input
                                                type="number"
                                                inputMode="decimal"
                                                min="0"
                                                step="0.01"
                                                placeholder="Efectivo contado"
                                                value={conteo[c.clave]}
                                                onChange={(e) => setConteo((previo) => ({ ...previo, [c.clave]: e.target.value }))}
                                                disabled={isSubmitting}
                                            />
                                        </label>
                                    ))}
                                </div>
                                {conteoCompleto ? (
                                    <div className={styles.resumenConteo}>
                                        <span>
                                            Total contado <b>{formatMoney(totalContado)}</b>
                                        </span>
                                        <span>
                                            Diferencia frente al estimado{" "}
                                            <b className={totalContado - estimado === 0 ? styles.positivo : styles.negativo}>
                                                {formatMoney(totalContado - estimado)}
                                            </b>
                                        </span>
                                    </div>
                                ) : (
                                    <p className={styles.ayuda}>
                                        Se guarda lo contado en cada caja. La diferencia frente al efectivo estimado solo se calcula si cuentas las tres.
                                    </p>
                                )}
                                <p className={styles.ayuda}>Solo efectivo. Es informativo y no cambia los saldos.</p>
                            </>
                        )}
                    </section>

                    <label className={styles.campo}>
                        <span>Observaciones</span>
                        <textarea
                            value={observaciones}
                            onChange={(event) => setObservaciones(event.target.value)}
                            placeholder="Notas opcionales para el cierre"
                            rows="2"
                            disabled={isSubmitting}
                        />
                    </label>

                    {error ? (
                        <p className={styles.alerta} role="alert">
                            {error}
                        </p>
                    ) : null}
                </form>

                <footer className={styles.pie}>
                    <button type="button" className={styles.botonSecundario} onClick={onClose} disabled={isSubmitting}>
                        Cancelar
                    </button>
                    <button type="submit" form="formularioCierre" className={styles.botonPrimario} disabled={isSubmitting || turnoQuery.isLoading}>
                        <i className={esNoche ? "bx bx-moon" : "bx bx-sun"} aria-hidden="true" />
                        {isSubmitting ? "Guardando..." : `Cerrar turno de ${esNoche ? "noche" : "mañana"}`}
                    </button>
                </footer>
            </div>
        </div>
    );
}
