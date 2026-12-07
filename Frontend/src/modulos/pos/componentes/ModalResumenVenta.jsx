import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import styles from "@/modulos/pos/estilos/ModalResumenVenta.module.scss";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import BotonImprimirRecibo from "@/modulos/ventas/componentes/BotonImprimirRecibo";

const CONCEPTOS = [
    ["productos", "Productos"],
    ["adicionales", "Adicionales"],
    ["recargas", "Recargas"],
    ["chance", "Chance"],
];

/**
 * Resumen al cerrar una mesa (decisión C5). Usa la respuesta del backend:
 * total, valores por concepto, dinero recibido y vueltas. En una venta permite
 * imprimir el recibo (sale de la venta ya guardada).
 */
export default function ModalResumenVenta({ resultado, pagos = [], metodosPago = [], cliente, aviso, alCerrar }) {
    const esVenta = resultado.tipo === "venta";
    const nombreMetodo = (id) => metodosPago.find((m) => m.id_metodo === Number(id))?.nombre || "Método";
    const vueltas = Number(resultado.vueltas || 0);

    return (
        <Modal
            titulo={esVenta ? `Venta #${resultado.id_registro} registrada` : `Deuda #${resultado.id_registro} registrada`}
            subtitulo={formatoFechaHora(resultado.fecha)}
            alCerrar={alCerrar}
            ancho="pequeno"
            pie={
                <>
                    {esVenta && <BotonImprimirRecibo idVenta={resultado.id_registro} />}
                    <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={alCerrar} autoFocus>
                        Aceptar
                    </button>
                </>
            }
        >
            <div className={styles.resumen}>
                {aviso && <p className={ui.aviso}>{aviso}</p>}

                {esVenta && vueltas > 0 && (
                    <div className={styles.vueltas}>
                        <span>Vueltas en efectivo</span>
                        <strong>{formatMoney(vueltas)}</strong>
                    </div>
                )}

                <dl className={styles.lineas}>
                    {CONCEPTOS.filter(([clave]) => Number(resultado.cajas?.[clave] || 0) > 0).map(([clave, texto]) => (
                        <div key={clave}>
                            <dt>{texto}</dt>
                            <dd>{formatMoney(resultado.cajas[clave])}</dd>
                        </div>
                    ))}
                    <div className={styles.total}>
                        <dt>Total</dt>
                        <dd>{formatMoney(resultado.total)}</dd>
                    </div>
                </dl>

                {esVenta ? (
                    <dl className={styles.lineas}>
                        {pagos
                            .filter((pago) => Number(pago.monto) > 0)
                            .map((pago, indice) => (
                                <div key={`${pago.id_metodo}-${indice}`}>
                                    <dt>{nombreMetodo(pago.id_metodo)}</dt>
                                    <dd>{formatMoney(pago.monto)}</dd>
                                </div>
                            ))}
                        <div className={styles.total}>
                            <dt>Recibido</dt>
                            <dd>{formatMoney(resultado.total_recibido)}</dd>
                        </div>
                        {vueltas === 0 && (
                            <div>
                                <dt>Vueltas</dt>
                                <dd>{formatMoney(0)}</dd>
                            </div>
                        )}
                    </dl>
                ) : (
                    <p className={ui.aviso}>
                        Queda como deuda{cliente ? ` de ${cliente}` : ""}. Los abonos se registran en Deudas.
                    </p>
                )}
            </div>
        </Modal>
    );
}
