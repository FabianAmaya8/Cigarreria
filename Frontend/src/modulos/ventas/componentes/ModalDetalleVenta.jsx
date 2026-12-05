import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import tabla from "@/compartido/ui/Tabla.module.scss";
import Etiqueta from "@/compartido/ui/Etiqueta";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { useVenta } from "@/modulos/ventas/hooks/useVentas";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import styles from "@/modulos/ventas/estilos/Ventas.module.scss";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import BotonImprimirRecibo from "@/modulos/ventas/componentes/BotonImprimirRecibo";

const CONCEPTOS = { recarga: "Recarga", chance: "Chance", adicional: "Adicional" };

/** Detalle de una venta: productos por presentación, conceptos, pagos y vueltas. */
export default function ModalDetalleVenta({ idVenta, alCerrar }) {
    const { data: venta, isLoading, error } = useVenta(idVenta);

    return (
        <Modal
            titulo={`Venta #${idVenta}`}
            subtitulo={venta ? `${formatoFechaHora(venta.fecha)} · ${venta.usuario || "Sin usuario"}` : undefined}
            alCerrar={alCerrar}
            ancho="grande"
            pie={
                <>
                    {/* Reimpresión: el recibo sale marcado como copia. */}
                    {venta && <BotonImprimirRecibo idVenta={idVenta} copia />}
                    <button type="button" className={ui.boton} onClick={alCerrar}>
                        Cerrar
                    </button>
                </>
            }
        >
            {isLoading && <Cargando />}
            {error && <MensajeError msg={error.message} />}
            {venta && (
                <div className={styles.detalle}>
                    <div className={styles.totales}>
                        <div>
                            <span>Total</span>
                            <strong>{formatMoney(venta.total)}</strong>
                        </div>
                        <div>
                            <span>Recibido</span>
                            <strong>{formatMoney(venta.total_recibido ?? venta.total_pagado)}</strong>
                        </div>
                        <div>
                            <span>Vueltas</span>
                            <strong>{formatMoney(venta.vueltas)}</strong>
                        </div>
                        <Etiqueta tipo={venta.estado === "pagada" ? "exito" : "neutro"}>{venta.estado}</Etiqueta>
                    </div>

                    {venta.detalles.length > 0 && (
                        <section>
                            <h4>Productos</h4>
                            <div className={tabla.tablaContenedor}>
                                <table className={tabla.tabla}>
                                    <thead>
                                        <tr>
                                            <th>Imagen</th>
                                            <th>Producto</th>
                                            <th>Cantidad</th>
                                            <th>Precio</th>
                                            <th>Subtotal</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {venta.detalles.map((d) => (
                                            <tr key={d.id_detalle_venta}>
                                                <td data-etiqueta="Imagen" className={styles.imagen}>
                                                    <ImagenPrevia src={d.imagen} alt={d.presentacion}/>
                                                </td>
                                                <td data-etiqueta="Producto">
                                                    <span>
                                                        {d.producto}
                                                        <small>{d.presentacion}</small>
                                                    </span>
                                                </td>
                                                <td data-etiqueta="Cantidad">
                                                    {d.cantidad}
                                                    {d.factor_conversion > 1 && <small>= {d.cantidad * d.factor_conversion} unidades</small>}
                                                </td>
                                                <td data-etiqueta="Precio">{formatMoney(d.precio_unitario)}</td>
                                                <td data-etiqueta="Subtotal">{formatMoney(d.subtotal)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )}

                    {venta.conceptos.length > 0 && (
                        <section>
                            <h4>Otros conceptos</h4>
                            <ul className={styles.lista}>
                                {venta.conceptos.map((c) => (
                                    <li key={c.id_concepto}>
                                        <span>
                                            {CONCEPTOS[c.tipo] || c.tipo}
                                            {c.descripcion ? ` · ${c.descripcion}` : ""}
                                            {c.caja && <small> (caja {c.caja})</small>}
                                        </span>
                                        <strong>{formatMoney(c.valor)}</strong>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    <section>
                        <h4>Pagos registrados</h4>
                        <ul className={styles.lista}>
                            {venta.pagos.map((p) => (
                                <li key={p.id_pago}>
                                    <span>
                                        {p.tipo === "vuelto" ? "Vueltas entregadas en efectivo" : p.metodo || "Sin método"}
                                        {p.observaciones && <small> · {p.observaciones}</small>}
                                    </span>
                                    <strong className={p.tipo === "vuelto" ? tabla.negativo : ""}>
                                        {p.tipo === "vuelto" ? "−" : ""}
                                        {formatMoney(p.monto)}
                                    </strong>
                                </li>
                            ))}
                        </ul>
                        <p className={ui.ayuda}>
                            Si el cliente pagó de más con el mismo método de las vueltas, se registra el pago neto.
                        </p>
                    </section>

                    {venta.observaciones && (
                        <p className={ui.ayuda}>
                            <b>Observaciones:</b> {venta.observaciones}
                        </p>
                    )}
                </div>
            )}
        </Modal>
    );
}
