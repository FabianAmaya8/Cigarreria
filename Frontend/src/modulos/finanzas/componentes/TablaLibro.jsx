import Swal from "sweetalert2";
import tabla from "@/compartido/ui/Tabla.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import styles from "@/modulos/finanzas/estilos/Finanzas.module.scss";
import Etiqueta from "@/compartido/ui/Etiqueta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha, formatoHora } from "@/compartido/utilidades/fechas";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";
import { useOperacionesFinanzas } from "@/modulos/finanzas/hooks/useFinanzas";
import { nombreTipoMovimiento, textoExtremo } from "@/modulos/finanzas/utilidades/finanzas.utilidades";
import { PersonaEnLinea } from "@/compartido/ui/Avatar";

/**
 * Movimientos del libro mayor. Con `conSentido` (historial de una caja) el monto se
 * muestra como entrada (+) o salida (−). El administrador puede revertir pagos a
 * terceros y ajustes vigentes (decisión D5). Con `incrustada` la tabla no dibuja su
 * propio borde porque ya está dentro de un panel.
 */
export default function TablaLibro({ movimientos = [], esAdmin = false, conSentido = false, incrustada = false }) {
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

    console.log("🚀 ~ TablaLibro ~ movimientos:", movimientos)
    return (
        <div className={`${tabla.tablaContenedor} ${styles.contenedorLibro} ${incrustada ? styles.tablaIncrustada : ""}`}>
            <table className={`${tabla.tabla} ${styles.tablaLibro}`}>
                <thead>
                    <tr>
                        <th>Fecha</th>
                        <th>Tipo</th>
                        <th>Origen → destino</th>
                        <th className={styles.alDerecha}>Monto</th>
                        <th>Detalle</th>
                        <th>Usuario</th>
                        {esAdmin && <th aria-label="Acciones" />}
                    </tr>
                </thead>
                <tbody>
                    {movimientos.map((m) => {
                        const salida = m.sentido === "salida";
                        const inactivo = m.revertido || m.estado !== "activo";
                        const detalle = m.concepto || m.observaciones;
                        return (
                            <tr key={m.id_movimiento} className={inactivo ? styles.filaInactiva : ""}>
                                <td data-etiqueta="Fecha" className={styles.colFecha}>
                                    <div className={styles.celdaFecha}>
                                        <strong>{formatoFecha(m.fecha)}</strong>
                                        <small>{formatoHora(m.fecha)}</small>
                                    </div>
                                </td>
                                <td data-etiqueta="Tipo" className={styles.colTipo}>
                                    <div className={styles.celdaTipo}>
                                        {conSentido && (
                                            <span
                                                className={`${styles.iconoSentido} ${salida ? styles.salida : styles.entrada}`}
                                                title={salida ? "Salida" : "Entrada"}
                                            >
                                                <i className={`bx ${salida ? "bx-up-arrow-alt" : "bx-down-arrow-alt"}`} aria-hidden="true" />
                                            </span>
                                        )}
                                        <div>
                                            <span>{nombreTipoMovimiento(m.tipo_movimiento)}</span>
                                            {m.naturaleza === "contable" && <small>Contable</small>}
                                        </div>
                                    </div>
                                </td>
                                <td data-etiqueta="Origen → destino" className={styles.colExtremos}>
                                    <div className={styles.celdaExtremos}>
                                        <span>{textoExtremo(m, "origen")}</span>
                                        <i className="bx bx-right-arrow-alt" aria-hidden="true" />
                                        <span>{textoExtremo(m, "destino")}</span>
                                    </div>
                                </td>
                                <td
                                    data-etiqueta="Monto"
                                    className={`${styles.celdaMonto} ${conSentido ? (salida ? tabla.negativo : tabla.positivo) : ""}`}
                                >
                                    {conSentido ? (salida ? "− " : "+ ") : ""}
                                    {formatMoney(m.monto)}
                                </td>
                                <td
                                    data-etiqueta="Detalle"
                                    className={`${styles.colDetalle} ${!detalle && !inactivo ? styles.sinDetalle : ""}`}
                                >
                                    <div className={styles.celdaDetalle}>
                                        <span title={detalle || undefined}>{detalle || "—"}</span>
                                        {(m.revertido || m.estado !== "activo") && (
                                            <div>
                                                {m.revertido && <Etiqueta tipo="neutro">Revertido</Etiqueta>}
                                                {m.estado !== "activo" && <Etiqueta tipo="aviso">{m.estado}</Etiqueta>}
                                            </div>
                                        )}
                                    </div>
                                </td>
                                <td data-etiqueta="Usuario" className={styles.colUsuario}>
                                    <span className={styles.celdaUsuario}>
                                        <PersonaEnLinea src={m.imgUsuario} nombre={m.usuario} />
                                    </span>
                                </td>
                                {esAdmin && (
                                    <td data-etiqueta="" className={styles.celdaAccion}>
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
