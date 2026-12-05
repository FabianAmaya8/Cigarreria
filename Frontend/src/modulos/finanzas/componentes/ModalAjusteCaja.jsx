import { useState } from "react";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import { useOperacionesFinanzas } from "@/modulos/finanzas/hooks/useFinanzas";
import { formatMoney } from "@/compartido/utilidades/formato";
import { notificar } from "@/compartido/utilidades/notificaciones";

/**
 * Ajuste explícito de saldo de una caja (solo administrador, regla F7). Se usa,
 * por ejemplo, para corregir una diferencia de cierre: la diferencia del conteo es
 * global, así que se elige la caja y el monto (no se autocompleta).
 */
export default function ModalAjusteCaja({ cajas = [], idCajaInicial, idCierre, alCerrar }) {
    const { ajustar } = useOperacionesFinanzas();
    const [idCaja, setIdCaja] = useState(String(idCajaInicial || cajas[0]?.id_caja || ""));
    const [sentido, setSentido] = useState("sumar");
    const [monto, setMonto] = useState("");
    const [motivo, setMotivo] = useState(idCierre ? `Diferencia del cierre #${idCierre}` : "");
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    const caja = cajas.find((c) => String(c.id_caja) === idCaja);

    const enviar = async (evento) => {
        evento.preventDefault();
        setError("");
        if (!(Number(monto) > 0)) return setError("Ingresa un monto mayor que cero.");
        if (motivo.trim().length < 3) return setError("Escribe el motivo (mínimo 3 caracteres).");
        setGuardando(true);
        try {
            await ajustar({
                id_caja: Number(idCaja),
                monto: sentido === "sumar" ? Number(monto) : -Number(monto),
                motivo: motivo.trim(),
                id_cierre: idCierre || undefined,
                clave_operacion: crypto.randomUUID(),
            });
            notificar("Ajuste registrado");
            alCerrar();
        } catch (fallo) {
            setError(fallo?.message || "No se pudo registrar el ajuste.");
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal
            titulo="Ajustar saldo de caja"
            subtitulo={idCierre ? `Relacionado con el cierre #${idCierre}` : undefined}
            alCerrar={alCerrar}
            bloqueado={guardando}
            ancho="pequeno"
            pie={
                <>
                    <button type="button" className={ui.boton} onClick={alCerrar} disabled={guardando}>
                        Cancelar
                    </button>
                    <button type="submit" form="formularioAjusteCaja" className={`${ui.boton} ${ui.peligro}`} disabled={guardando}>
                        {guardando ? "Guardando..." : "Registrar ajuste"}
                    </button>
                </>
            }
        >
            <form id="formularioAjusteCaja" className={ui.formulario} onSubmit={enviar} noValidate>
                <label className={ui.campo}>
                    Caja
                    <select value={idCaja} onChange={(e) => setIdCaja(e.target.value)}>
                        {cajas.map((c) => (
                            <option key={c.id_caja} value={c.id_caja}>
                                {c.nombre}
                            </option>
                        ))}
                    </select>
                    {caja && <span className={ui.ayuda}>Saldo actual: {formatMoney(caja.saldo_actual)}</span>}
                </label>
                <div className={ui.fila}>
                    <label className={ui.campo}>
                        Tipo
                        <select value={sentido} onChange={(e) => setSentido(e.target.value)}>
                            <option value="sumar">Sumar a la caja</option>
                            <option value="restar">Restar de la caja</option>
                        </select>
                    </label>
                    <label className={ui.campo}>
                        Monto
                        <input type="number" min="1" step="any" value={monto} onChange={(e) => setMonto(e.target.value)} autoFocus />
                    </label>
                </div>
                <label className={ui.campo}>
                    Motivo
                    <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} />
                </label>
                <p className={ui.ayuda}>El ajuste queda en el libro mayor y puede revertirse después.</p>
                {error && (
                    <p className={ui.errorGeneral} role="alert">
                        {error}
                    </p>
                )}
            </form>
        </Modal>
    );
}
