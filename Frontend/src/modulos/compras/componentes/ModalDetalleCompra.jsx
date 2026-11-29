import styles from "@/modulos/compras/estilos/Compras.module.scss";

import ModalShell from "@/modulos/compras/componentes/ModalShell";

import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoDiaCalendario, formatoFechaHora } from "@/compartido/utilidades/fechas";
import { getProveedorNombre } from "@/modulos/compras/utilidades/compras.utilidades";
import EnlaceArchivo from "@/compartido/componentes/EnlaceArchivo";
import { confirmar } from "@/compartido/utilidades/notificaciones";

// La factura subida se guarda en esta carpeta; antes el campo admitía texto libre.
const esArchivoGuardado = (ruta) => String(ruta || "").startsWith("compras/facturas/");

function ModalDetalleCompra({
    open,
    compra,
    alertas = [],
    onClose,
    onEdit,
    onReceive,
    onPay,
    onReturn,
    onCompensate,
    onSubirFactura,
    onAnularPago,
    subiendoFactura = false,
}) {
    if (!open || !compra) return null;

    return (
        <ModalShell
            open={open}
            title={`Compra #${compra.id_compra}`}
            subtitle={`Proveedor: ${getProveedorNombre(compra)} | Factura: ${
                compra.numero_factura || "Sin factura"
            }`}
            onClose={onClose}
        >
            <div className={styles.modalBody}>
                {alertas.length ? (
                    <section className={styles.panel}>
                        <div className={styles.panelHeader}>
                            <div>
                                <h4>Alertas</h4>
                                <p>Mensajes generados por el backend.</p>
                            </div>

                            <span
                                className={`${styles.badge} ${styles.badgeWarning}`}
                            >
                                {alertas.length}
                            </span>
                        </div>

                        <div className={styles.stack}>
                            {alertas.map((alerta, index) => (
                                <div
                                    key={`${alerta.tipo}-${index}`}
                                    className={`${styles.alert} ${
                                        alerta.severidad === "error"
                                            ? styles.alertDanger
                                            : styles.alertInfo
                                    }`}
                                >
                                    <strong>{alerta.tipo}</strong>
                                    <div>{alerta.mensaje}</div>
                                </div>
                            ))}
                        </div>
                    </section>
                ) : null}

                <section className={styles.detailGrid}>
                    <article className={styles.detailCard}>
                        <strong>Estados</strong>
                        <span>Pedido: {compra.estado_pedido}</span>
                        <span>
                            Recepción: {compra.estado_recepcion}
                        </span>
                        <span>Pago: {compra.estado_pago}</span>
                    </article>

                    <article className={styles.detailCard}>
                        <strong>Totales</strong>
                        <span>
                            Total: {formatMoney(compra.total)}
                        </span>
                        <span>
                            Pagado: {formatMoney(compra.total_pagado)}
                        </span>
                        <span>
                            Saldo: {formatMoney(compra.saldo_pendiente)}
                        </span>
                    </article>

                    <article className={styles.detailCard}>
                        <strong>Fechas</strong>
                        <span>
                            Pedido: {formatoFechaHora(compra.fecha_pedido)}
                        </span>
                        <span>
                            Entrega: {formatoDiaCalendario(compra.fecha_entrega)}
                        </span>
                        <span>
                            Recepción:{" "}
                            {formatoFechaHora(compra.fecha_recepcion)}
                        </span>
                    </article>

                    <article className={styles.detailCard}>
                        <strong>Factura y notas</strong>
                        <span>
                            Factura:{" "}
                            {compra.numero_factura || "Sin factura"}
                        </span>
                        <span>
                            Archivo:{" "}
                            {esArchivoGuardado(compra.archivo_factura) ? (
                                <EnlaceArchivo ruta={compra.archivo_factura}>Ver factura</EnlaceArchivo>
                            ) : (
                                compra.archivo_factura || "Sin archivo"
                            )}
                        </span>
                        {onSubirFactura && (
                            <label className={`${styles.button} ${styles.buttonGhost}`}>
                                {subiendoFactura
                                    ? "Subiendo..."
                                    : esArchivoGuardado(compra.archivo_factura)
                                      ? "Reemplazar factura"
                                      : "Subir factura (PDF o imagen)"}
                                <input
                                    type="file"
                                    accept="application/pdf,image/jpeg,image/png,image/webp"
                                    hidden
                                    disabled={subiendoFactura}
                                    onChange={(event) => {
                                        const archivo = event.target.files?.[0];
                                        event.target.value = "";
                                        if (archivo) onSubirFactura(archivo);
                                    }}
                                />
                            </label>
                        )}
                        <span>
                            Observaciones:{" "}
                            {compra.observaciones ||
                                "Sin observaciones"}
                        </span>
                    </article>
                </section>

                <section className={styles.panel}>
                    <div className={styles.panelHeader}>
                        <div>
                            <h4>Productos</h4>
                            <p>Líneas de detalle de la compra.</p>
                        </div>

                        <span
                            className={`${styles.badge} ${styles.badgeInfo}`}
                        >
                            {compra.detalles?.length || 0} líneas
                        </span>
                    </div>

                    <div className={styles.tableWrap}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th>Producto</th>
                                    <th>Cant. pedida</th>
                                    <th>Cant. recibida</th>
                                    <th>Precio pedido</th>
                                    <th>Precio recibido</th>
                                    <th>Subtotal</th>
                                    <th>Estado</th>
                                </tr>
                            </thead>

                            <tbody>
                                {(compra.detalles || []).map(
                                    (detalle) => (
                                        <tr
                                            key={
                                                detalle.id_detalle_compra
                                            }
                                        >
                                            <td data-label="Producto">
                                                <div
                                                    className={
                                                        styles.stack
                                                    }
                                                >
                                                    <strong>
                                                        {detalle.presentacion?.nombre ||
                                            `Presentación ${detalle.id_presentacion}`}
                                                    </strong>

                                                    <span
                                                        className={
                                                            styles.muted
                                                        }
                                                    >
                                                        {detalle.presentacion?.codigo_barras ||
                                                            "Sin código"}
                                                    </span>
                                                </div>
                                            </td>

                                            <td data-label="Cant. pedida">
                                                {
                                                    detalle.cantidad_solicitada
                                                }
                                            </td>

                                            <td data-label="Cant. recibida">
                                                {
                                                    detalle.cantidad_recibida
                                                }
                                            </td>

                                            <td data-label="Precio pedido">
                                                {formatMoney(
                                                    detalle.precio_pedido
                                                )}
                                            </td>

                                            <td data-label="Precio recibido">
                                                {formatMoney(
                                                    detalle.precio_recibido ??
                                                        detalle.precio_pedido
                                                )}
                                            </td>

                                            <td data-label="Subtotal">
                                                {formatMoney(
                                                    detalle.precio_pedido * detalle.cantidad_solicitada
                                                )}
                                            </td>

                                            <td data-label="Estado">
                                                <span
                                                    className={`${styles.badge} ${
                                                        detalle.estado ===
                                                        "completo"
                                                            ? styles.badgeActive
                                                            : detalle.estado ===
                                                                "parcial"
                                                              ? styles.badgeWarning
                                                              : styles.badgeInactive
                                                    }`}
                                                >
                                                    {detalle.estado}
                                                </span>
                                            </td>
                                        </tr>
                                    )
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

                <section className={styles.panel}>
                    <div className={styles.panelHeader}>
                        <div>
                            <h4>Pagos</h4>
                            <p>Pagos registrados y anulados, con su origen.</p>
                        </div>
                        <span className={`${styles.badge} ${styles.badgeInfo}`}>{compra.pagos?.length || 0}</span>
                    </div>

                    {!compra.pagos?.length ? (
                        <p className={styles.fieldHint}>Aún no hay pagos.</p>
                    ) : (
                        <div className={styles.stack}>
                            {compra.pagos.map((pago) => {
                                const anulado = pago.estado === "anulado";
                                const origenCaja = pago.origenes.find((o) => o.tipo_origen === "caja");
                                return (
                                    <div key={pago.id_pago_compra} className={`${styles.pagoFila} ${anulado ? styles.pagoAnulado : ""}`}>
                                        <div>
                                            <strong>{formatMoney(pago.monto)}</strong>
                                            <small>
                                                {formatoFechaHora(pago.fecha_pago)}
                                                {pago.usuario ? ` · ${pago.usuario}` : ""}
                                            </small>
                                            <small>
                                                {pago.origenes
                                                    .map((o) => `${o.tipo_origen === "caja" ? "Caja" : "Bolsillo"} ${o.nombre_origen || o.id_origen}: ${formatMoney(o.monto)}`)
                                                    .join(" · ")}
                                            </small>
                                        </div>
                                        <span className={`${styles.badge} ${anulado ? styles.badgeInactive : styles.badgeActive}`}>
                                            {anulado ? "Anulado" : "Registrado"}
                                        </span>
                                        {!anulado && (
                                            <div className={styles.inlineActions}>
                                                {origenCaja && onCompensate && (
                                                    <button
                                                        type="button"
                                                        className={`${styles.button} ${styles.buttonGhost}`}
                                                        title="Si lo pagó una caja con dinero de un bolsillo, el bolsillo puede devolverlo"
                                                        onClick={() =>
                                                            onCompensate({
                                                                id_caja: String(origenCaja.id_origen),
                                                                monto_original: origenCaja.monto,
                                                                id_compra: compra.id_compra,
                                                                id_pago_compra: pago.id_pago_compra,
                                                            })
                                                        }
                                                    >
                                                        Crear compensación
                                                    </button>
                                                )}
                                                {onAnularPago && (
                                                    <button
                                                        type="button"
                                                        className={`${styles.button} ${styles.buttonGhost}`}
                                                        onClick={async () => {
                                                            const seguro = await confirmar({
                                                                titulo: "¿Anular este pago?",
                                                                texto: `El dinero (${formatMoney(pago.monto)}) vuelve a su origen y queda el registro de la anulación.`,
                                                                textoConfirmar: "Anular pago",
                                                                peligroso: true,
                                                            });
                                                            if (seguro) onAnularPago(pago);
                                                        }}
                                                    >
                                                        Anular
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>

                <div className={styles.inlineActions}>
                    {!compra.fecha_recepcion ? (
                        <button
                            type="button"
                            className={`${styles.button} ${styles.buttonGhost}`}
                            onClick={onEdit}
                        >
                            Editar
                        </button>
                    ) : null}

                    {!compra.fecha_recepcion ? (
                        <button
                            type="button"
                            className={`${styles.button} ${styles.buttonPrimary}`}
                            onClick={onReceive}
                        >
                            Recibir compra
                        </button>
                    ) : null}

                    {Number(compra.saldo_pendiente || 0) > 0 ? (
                        <button
                            type="button"
                            className={`${styles.button} ${styles.buttonSecondary}`}
                            onClick={onPay}
                        >
                            Registrar pago
                        </button>
                    ) : null}

                    {compra.fecha_recepcion ? (
                        <button
                            type="button"
                            className={`${styles.button} ${styles.buttonGhost}`}
                            onClick={onReturn}
                        >
                            Registrar devolución
                        </button>
                    ) : null}

                    <button
                        type="button"
                        className={`${styles.button} ${styles.buttonGhost}`}
                        onClick={() => onCompensate({ id_compra: compra.id_compra })}
                    >
                        Crear compensación
                    </button>
                </div>
            </div>
        </ModalShell>
    );
}

export default ModalDetalleCompra;