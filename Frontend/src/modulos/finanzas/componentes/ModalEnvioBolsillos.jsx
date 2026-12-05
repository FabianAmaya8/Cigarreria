import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import { useOperacionesFinanzas } from "@/modulos/finanzas/hooks/useFinanzas";
import { obtenerResumenTerceros } from "@/modulos/proveedores/servicios/terceros.servicio";
import { formatMoney } from "@/compartido/utilidades/formato";
import { notificar } from "@/compartido/utilidades/notificaciones";

/**
 * Envío de Chance o Recargas al disponible de bolsillos (decisión P1: administrador y
 * vendedor). No puede superar el saldo de la caja. Se avisa, solo como información,
 * cuánto queda pendiente de pagar al tercero de esa caja.
 */
export default function ModalEnvioBolsillos({ caja, alCerrar }) {
    const { enviarBolsillos } = useOperacionesFinanzas();
    const [monto, setMonto] = useState("");
    const [motivo, setMotivo] = useState("");
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);
    // Una clave por envío: si se reintenta por un corte de red, no se envía dos veces.
    const [clave] = useState(() => crypto.randomUUID());

    const { data: resumen } = useQuery({ queryKey: ["terceros", "resumen", "", ""], queryFn: () => obtenerResumenTerceros({}) });
    const tercero = resumen?.cajas?.find((c) => c.id_caja === caja.id_caja);
    const saldo = Number(caja.saldo_actual || 0);
    const numero = Number(monto);
    const pendiente = Number(tercero?.pendiente || 0);
    const quedaria = saldo - (numero || 0);

    const enviar = async (evento) => {
        evento.preventDefault();
        setError("");
        if (!(numero > 0)) return setError("Ingresa un monto mayor que cero.");
        if (numero > saldo) return setError(`No puedes enviar más del saldo de ${caja.nombre} (${formatMoney(saldo)}).`);
        setGuardando(true);
        try {
            await enviarBolsillos({ id_caja: caja.id_caja, monto: numero, motivo: motivo.trim() || undefined, clave_operacion: clave });
            notificar("Enviado a bolsillos");
            alCerrar();
        } catch (fallo) {
            setError(fallo?.message || "No se pudo registrar el envío.");
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal
            titulo={`Enviar de ${caja.nombre} a bolsillos`}
            subtitulo={`Saldo actual: ${formatMoney(saldo)}`}
            alCerrar={alCerrar}
            bloqueado={guardando}
            ancho="pequeno"
            pie={
                <>
                    <button type="button" className={ui.boton} onClick={alCerrar} disabled={guardando}>
                        Cancelar
                    </button>
                    <button type="submit" form="formularioEnvioBolsillos" className={`${ui.boton} ${ui.primario}`} disabled={guardando}>
                        {guardando ? "Enviando..." : "Enviar"}
                    </button>
                </>
            }
        >
            <form id="formularioEnvioBolsillos" className={ui.formulario} onSubmit={enviar} noValidate>
                <label className={ui.campo}>
                    Monto
                    <input type="number" min="1" max={saldo} step="any" value={monto} onChange={(e) => setMonto(e.target.value)} autoFocus />
                    {numero > 0 && numero <= saldo && <span className={ui.ayuda}>Quedarán {formatMoney(quedaria)} en {caja.nombre}.</span>}
                </label>
                <label className={ui.campo}>
                    Motivo (opcional)
                    <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} />
                </label>
                {tercero && pendiente > 0 && (
                    <p className={ui.aviso}>
                        Pendiente de pagar a {tercero.tercero_activo?.nombre || "el tercero"}: <b>{formatMoney(pendiente)}</b>.
                        {quedaria < pendiente && " Después del envío el saldo de la caja no alcanzaría para pagarle todo."}
                    </p>
                )}
                {error && (
                    <p className={ui.errorGeneral} role="alert">
                        {error}
                    </p>
                )}
            </form>
        </Modal>
    );
}
