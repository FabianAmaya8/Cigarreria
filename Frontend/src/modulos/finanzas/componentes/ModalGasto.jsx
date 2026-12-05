import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { notificar } from "@/compartido/utilidades/notificaciones";
import { obtenerTurnoActual } from "@/modulos/cierre-dia/servicios/cierre-dia.servicio";
import { useMetodosGasto, useOperacionesGastos } from "@/modulos/finanzas/hooks/useGastos";
import { claveUnica } from "@/modulos/pos/utilidades/mesas";

const CAJA_PRINCIPAL = 1;

/**
 * Registra un gasto pagado con dinero de la caja Principal (almuerzo,
 * empanadas…). Con un método de efectivo también resta del efectivo estimado
 * del turno, y no puede superarlo.
 */
export default function ModalGasto({ alCerrar }) {
    const { registrar } = useOperacionesGastos();
    const { data: metodos = [] } = useMetodosGasto();
    const turno = useQuery({
        queryKey: [...llaves.cierreDia.todos, "turno-actual"],
        queryFn: obtenerTurnoActual,
        staleTime: 0,
    });

    const [descripcion, setDescripcion] = useState("");
    const [monto, setMonto] = useState("");
    const [idMetodo, setIdMetodo] = useState("");
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);
    // Una clave por ventana: un doble clic o un reintento no duplica el gasto.
    const clave = useRef(claveUnica()).current;

    const metodo = metodos.find((m) => String(m.id_metodo) === idMetodo) || metodos[0];
    const saldoPrincipal = turno.data?.cajas?.find((c) => c.id_caja === CAJA_PRINCIPAL)?.saldo_actual;
    const efectivoEstimado = turno.data?.efectivo?.estimado;

    const enviar = async (evento) => {
        evento.preventDefault();
        setError("");
        if (!descripcion.trim()) return setError("Escribe en qué se gastó.");
        if (!(Number(monto) > 0)) return setError("Ingresa un monto mayor que cero.");
        if (!metodo) return setError("Elige el método con que se pagó.");
        setGuardando(true);
        try {
            await registrar({
                descripcion: descripcion.trim(),
                monto: Number(monto),
                id_metodo: metodo.id_metodo,
                clave_operacion: clave,
            });
            notificar("Gasto registrado");
            alCerrar();
        } catch (fallo) {
            setError(fallo?.message || "No se pudo registrar el gasto.");
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal
            titulo="Registrar gasto"
            subtitulo="Sale de la caja Principal"
            alCerrar={alCerrar}
            bloqueado={guardando}
            ancho="pequeno"
            pie={
                <>
                    <button type="button" className={ui.boton} onClick={alCerrar} disabled={guardando}>
                        Cancelar
                    </button>
                    <button type="submit" form="formularioGasto" className={`${ui.boton} ${ui.primario}`} disabled={guardando}>
                        {guardando ? "Guardando..." : "Registrar gasto"}
                    </button>
                </>
            }
        >
            <form id="formularioGasto" className={ui.formulario} onSubmit={enviar} noValidate>
                <label className={ui.campo}>
                    ¿En qué se gastó?
                    <input
                        value={descripcion}
                        onChange={(e) => setDescripcion(e.target.value)}
                        maxLength={255}
                        placeholder="Ej.: almuerzo, empanadas, sándwiches"
                        autoFocus
                    />
                </label>
                <div className={ui.fila}>
                    <label className={ui.campo}>
                        Monto
                        <input type="number" inputMode="numeric" min="1" step="any" value={monto} onChange={(e) => setMonto(e.target.value)} />
                    </label>
                    <label className={ui.campo}>
                        Pagado con
                        <select value={metodo ? String(metodo.id_metodo) : ""} onChange={(e) => setIdMetodo(e.target.value)}>
                            {metodos.map((m) => (
                                <option key={m.id_metodo} value={m.id_metodo}>
                                    {m.nombre}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
                <p className={ui.ayuda}>
                    {saldoPrincipal !== undefined && <>Saldo de Principal: {formatMoney(saldoPrincipal)}. </>}
                    {metodo?.es_efectivo
                        ? efectivoEstimado !== undefined && <>Efectivo estimado del turno: {formatMoney(efectivoEstimado)}; el gasto lo descuenta.</>
                        : "Con este método el gasto solo baja el saldo de Principal, no el efectivo del cajón."}
                </p>
                {error && (
                    <p className={ui.errorGeneral} role="alert">
                        {error}
                    </p>
                )}
            </form>
        </Modal>
    );
}
