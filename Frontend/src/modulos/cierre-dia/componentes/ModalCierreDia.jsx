import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LuX } from "react-icons/lu";
import styles from "@/modulos/cierre-dia/estilos/CierreDia.module.scss";
import { formatMoney } from "@/compartido/utilidades/formato";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerTurnoActual } from "@/modulos/cierre-dia/servicios/cierre-dia.servicio";

const CONTEO_VACIO = { principal: "", recargas: "", chance: "" };

/**
 * Cierre de turno de las tres cajas (REGLAS.md §11).
 * - Mañana: sin conteo físico ni envío a bolsillos.
 * - Noche: envío opcional desde Principal y conteo físico opcional del
 *   efectivo de las tres cajas (informativo; no modifica saldos).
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
    const [observaciones, setObservaciones] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        if (!open) {
            setDejar("");
            setContar(false);
            setConteo(CONTEO_VACIO);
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

    const principal = turnoActual?.cajas?.find((c) => c.id_caja === 1);
    const saldoPrincipal = Number(principal?.saldo_teorico || 0);
    const esNoche = turno === "noche";
    const envio = esNoche && dejar !== "" ? Math.max(0, saldoPrincipal - Number(dejar)) : 0;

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
        const monto = envio;

        let efectivoContado = null;
        if (esNoche && contar) {
            if (Object.values(conteo).some((v) => v === "" || Number(v) < 0)) {
                setError("El conteo físico debe incluir el efectivo de las tres cajas.");
                return;
            }
            efectivoContado = {
                principal: Number(conteo.principal),
                recargas: Number(conteo.recargas),
                chance: Number(conteo.chance),
            };
        }

        try {
            await onSubmit({
                turno,
                monto_envio_bolsillos: monto,
                efectivo_contado: efectivoContado,
                observaciones: observaciones.trim() || null,
            });
        } catch (submissionError) {
            setError(submissionError?.message || "No se pudo realizar el cierre.");
        }
    }

    if (!open) return null;

    return (
        <div className={styles.modalBackdrop} onClick={onClose}>
            <div className={styles.modal} onClick={(event) => event.stopPropagation()}>
                <header className={styles.modalHeader}>
                    <div>
                        <span className={styles.kicker}>Realizar cierre</span>
                        <h4 className={styles.modalTitle}>Cierre de turno</h4>
                    </div>
                    <button type="button" className={styles.modalClose} onClick={onClose} disabled={isSubmitting}>
                        <LuX size={18} />
                    </button>
                </header>

                <form className={styles.formGrid} onSubmit={handleSubmit}>
                    <label className={styles.field}>
                        <span className={styles.fieldLabel}>Turno</span>
                        <select className={styles.fieldInput} value={turno} onChange={(e) => setTurno(e.target.value)} disabled={isSubmitting}>
                            <option value="manana">Mañana</option>
                            <option value="noche">Noche</option>
                        </select>
                        <span className={styles.fieldHint}>
                            {esNoche
                                ? "Permite enviar dinero de Principal a bolsillos y contar el efectivo."
                                : "Registra los saldos; continúan en el turno de noche."}
                        </span>
                    </label>

                    {/* Saldos teóricos del turno */}
                    {turnoQuery.isLoading && <p className={styles.fieldHint}>Calculando el turno actual...</p>}
                    {turnoActual && (
                        <div className={styles.field + " " + styles.fieldFull}>
                            <span className={styles.fieldLabel}>Saldos teóricos al cierre</span>
                            {turnoActual.cajas.map((caja) => (
                                <span key={caja.id_caja} className={styles.fieldHint}>
                                    {caja.caja}: apertura {formatMoney(caja.saldo_apertura)} + entradas {formatMoney(caja.entradas)}
                                    {" "}- salidas {formatMoney(caja.salidas)} = <b>{formatMoney(caja.saldo_teorico)}</b>
                                </span>
                            ))}
                            <span className={styles.fieldHint}>
                                Efectivo estimado del turno: <b>{formatMoney(turnoActual.efectivo.estimado)}</b>
                            </span>
                            {turnoActual.metodos_pago.map((m) => (
                                <span key={m.id_metodo_pago} className={styles.fieldHint}>
                                    {m.nombre}: recibido {formatMoney(m.total_recibido)}, vueltas {formatMoney(m.total_vueltas)}, neto {formatMoney(m.total)}
                                </span>
                            ))}
                        </div>
                    )}

                    {esNoche && (
                        <label className={styles.field}>
                            <span className={styles.fieldLabel}>Cantidad a dejar en Principal</span>
                            <input
                                className={styles.fieldInput}
                                type="number"
                                min="0"
                                step="0.01"
                                value={dejar}
                                onChange={(e) => setDejar(e.target.value)}
                                placeholder="Ej. 200000 (vacío: no se envía nada)"
                                disabled={isSubmitting}
                            />
                            <span className={styles.fieldHint}>
                                Principal tiene {formatMoney(saldoPrincipal)}. Se enviará a bolsillos:{" "}
                                <b>{formatMoney(envio)}</b> (sin importar el método con que se cobró).
                            </span>
                        </label>
                    )}

                    {esNoche && (
                        <label className={styles.field + " " + styles.fieldFull}>
                            <span className={styles.fieldLabel}>
                                <input type="checkbox" checked={contar} onChange={(e) => setContar(e.target.checked)} disabled={isSubmitting} />
                                {" "}Registrar conteo físico de efectivo (opcional)
                            </span>
                            {contar && (
                                <>
                                    {[["principal", "Principal"], ["recargas", "Recargas"], ["chance", "Chance"]].map(([clave, nombre]) => (
                                        <input
                                            key={clave}
                                            className={styles.fieldInput}
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            placeholder={`Efectivo contado en ${nombre}`}
                                            value={conteo[clave]}
                                            onChange={(e) => setConteo((c) => ({ ...c, [clave]: e.target.value }))}
                                            disabled={isSubmitting}
                                        />
                                    ))}
                                    <span className={styles.fieldHint}>
                                        Solo efectivo. La diferencia frente al efectivo estimado es informativa y no cambia los saldos.
                                    </span>
                                </>
                            )}
                        </label>
                    )}

                    <label className={styles.field + " " + styles.fieldFull}>
                        <span className={styles.fieldLabel}>Observaciones</span>
                        <textarea
                            className={styles.fieldTextarea}
                            value={observaciones}
                            onChange={(event) => setObservaciones(event.target.value)}
                            placeholder="Notas opcionales para el cierre"
                            rows="3"
                            disabled={isSubmitting}
                        />
                    </label>

                    {error ? <p className={styles.alert}>{error}</p> : null}

                    <footer className={styles.modalFooter}>
                        <button type="button" className={styles.cancelButton} onClick={onClose} disabled={isSubmitting}>
                            Cancelar
                        </button>
                        <button type="submit" className={styles.saveButton} disabled={isSubmitting || turnoQuery.isLoading}>
                            {isSubmitting ? "Guardando..." : `Cerrar turno de ${esNoche ? "noche" : "mañana"}`}
                        </button>
                    </footer>
                </form>
            </div>
        </div>
    );
}
