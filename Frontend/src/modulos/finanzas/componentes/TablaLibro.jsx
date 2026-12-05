import Swal from "sweetalert2";
import tabla from "@/compartido/ui/Tabla.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import Etiqueta from "@/compartido/ui/Etiqueta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";
import { useOperacionesFinanzas } from "@/modulos/finanzas/hooks/useFinanzas";
import { nombreTipoMovimiento, textoExtremos } from "@/modulos/finanzas/utilidades/finanzas.utilidades";

/**
 * Movimientos del libro mayor. Con `conSentido` (historial de una caja) el monto se
 * muestra como entrada (+) o salida (−). El administrador puede revertir pagos a
 * terceros y ajustes vigentes (decisión D5).
 */
export default function TablaLibro({ movimientos = [], esAdmin = false, conSentido = false }) {
    const { revertir } = useOperacionesFinanzas();

    const pedirReversion = async (movimiento) => {
        const { value: motivo, isConfirmed } = await Swal.fire({
            icon: "warning",
            title: `Revertir ${nombreTipoMovimiento(movimiento.tipo_movimiento).toLowerCase()}`,
            html: `Se registra un movimiento contrario por <b>${formatMoney(movimiento.monto)}</b>. El original se conserva.`,
            input: "text",
            inputLabel: "Motivo (obligatorio)",
            inputValidator: (valor) => (!valor || valor.trim().length < 3 ? "Escribe el motivo (mínimo 3 caracteres)" : undefined),
            showCancelButton: true,
            confirmButtonText: "Revertir",
            cancelButtonText: "Cancelar",
            confirmButtonColor: "var(--danger)",
            reverseButtons: true,
        });
        if (!isConfirmed) return;
        try {
            await revertir({ id: movimiento.id_movimiento, motivo: motivo.trim() });
            notificar("Movimiento revertido");
        } catch (error) {
            errorGrave("No se pudo revertir", error);
        }
    };

    return (
        <div className={tabla.tablaContenedor}>
            <table className={tabla.tabla}>
                <thead>
                    <tr>
                        <th>Fecha</th>
                        <th>Tipo</th>
                        <th>Origen → destino</th>
                        <th>Monto</th>
                        <th>Detalle</th>
                        <th>Usuario</th>
                        {esAdmin && <th />}
                    </tr>
                </thead>
                <tbody>
                    {movimientos.map((m) => {
                        const salida = m.sentido === "salida";
                        return (
                            <tr key={m.id_movimiento}>
                                <td data-etiqueta="Fecha">{formatoFechaHora(m.fecha)}</td>
                                <td data-etiqueta="Tipo">
                                    <span>
                                        {nombreTipoMovimiento(m.tipo_movimiento)}
                                        {m.naturaleza === "contable" && <small>Contable</small>}
                                    </span>
                                </td>
                                <td data-etiqueta="Origen → destino">{textoExtremos(m)}</td>
                                <td data-etiqueta="Monto" className={conSentido ? (salida ? tabla.negativo : tabla.positivo) : ""}>
                                    {conSentido ? (salida ? "−" : "+") : ""}
                                    {formatMoney(m.monto)}
                                </td>
                                <td data-etiqueta="Detalle">
                                    <span>
                                        {m.concepto || m.observaciones || "—"}
                                        {m.revertido && <Etiqueta tipo="neutro">Revertido</Etiqueta>}
                                        {m.estado !== "activo" && <Etiqueta tipo="neutro">{m.estado}</Etiqueta>}
                                    </span>
                                </td>
                                <td data-etiqueta="Usuario">{m.usuario || "—"}</td>
                                {esAdmin && (
                                    <td data-etiqueta="">
                                        {m.reversible && (
                                            <button type="button" className={`${ui.boton} ${ui.pequeno}`} onClick={() => pedirReversion(m)}>
                                                <i className="bx bx-undo" aria-hidden="true" />
                                                Revertir
                                            </button>
                                        )}
                                    </td>
                                )}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
