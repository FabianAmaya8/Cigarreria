import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import { getProveedorNombre } from "@/modulos/compras/utilidades/compras.utilidades";
import EtiquetaPendiente from "@/compartido/componentes/EtiquetaPendiente";
import useConexion from "@/compartido/hooks/useConexion";
import { esIdLocal } from "@/compartido/servicios/colaOperaciones";

const SOLO_EN_LINEA = "Requiere conexión con el servidor";

/**
 * Sin conexión (PLAN_OFFLINE.md, B3) solo se crean y editan compras (cabecera y cancelación) por la
 * cola; recibir, pagar y devolver mueven stock o dinero y siguen solo en línea. Las compras creadas
 * sin conexión se pueden corregir mientras no se sincronicen.
 */
export default function TablaCompras({
    compras, onView, onEdit, onReceive, onPay, onReturn, styles,
}) {
    const { conectado } = useConexion();
    return (
        <section className={styles.section}>
            <div className={styles.sectionHeader}>
                <div>
                    <h3>Listado de compras</h3>
                    <p>Usa los botones de acción para avanzar cada compra por su ciclo completo.</p>
                </div>
                <span className={`${styles.badge} ${styles.badgeInfo}`}>
                    {compras.length} registros
                </span>
            </div>
            <div className={styles.tableWrap}>
                <table className={styles.table}>
                    <thead>
                        <tr>
                            <th>Factura</th><th>Proveedor</th><th>Estados</th>
                            <th>Total</th><th>Pagado</th><th>Saldo</th><th>Fecha</th><th>Acciones</th>
                        </tr>
                    </thead>
                    <tbody>
                        {compras.map((compra) => (
                            <tr key={compra.id_compra}>
                                <td data-label="Factura">
                                    <div className={styles.stack}>
                                        <strong>
                                            {compra.numero_factura ||
                                                (esIdLocal(compra.id_compra) ? "Compra nueva" : `Compra #${compra.id_compra}`)}
                                        </strong>
                                        <span className={styles.muted}>{compra.archivo_factura || "Sin archivo"}</span>
                                        <EtiquetaPendiente pendiente={compra._pendiente} />
                                    </div>
                                </td>
                                <td data-label="Proveedor">{getProveedorNombre(compra)}</td>
                                <td data-label="Estados">
                                    <div className={styles.stack}>
                                        <span className={`${styles.badge} ${styles.badgeInfo}`}>{compra.estado_pedido}</span>
                                        <span className={`${styles.badge} ${compra.estado_recepcion === "completa" ? styles.badgeActive : compra.estado_recepcion === "parcial" ? styles.badgeWarning : styles.badgeInactive}`}>
                                            {compra.estado_recepcion}
                                        </span>
                                        <span className={`${styles.badge} ${compra.estado_pago === "pagada" ? styles.badgeActive : compra.estado_pago === "parcial" ? styles.badgeWarning : styles.badgeInactive}`}>
                                            {compra.estado_pago}
                                        </span>
                                    </div>
                                </td>
                                <td data-label="Total">{formatMoney(compra.total)}</td>
                                <td data-label="Pagado">{formatMoney(compra.total_pagado)}</td>
                                <td data-label="Saldo">{formatMoney(compra.saldo_pendiente)}</td>
                                <td data-label="Fecha">{formatoFechaHora(compra.fecha_pedido)}</td>
                                <td data-label="Acciones">
                                    {esIdLocal(compra.id_compra) ? (
                                        <div className={styles.inlineActions}>
                                            <button type="button" className={`${styles.button} ${styles.buttonGhost} ${styles.buttonSmall}`} onClick={() => onEdit(compra)}>Corregir</button>
                                        </div>
                                    ) : (
                                    <div className={styles.inlineActions}>
                                        <button type="button" className={`${styles.button} ${styles.buttonGhost} ${styles.buttonSmall}`} onClick={() => onView(compra.id_compra)}>Ver</button>
                                        {!compra.fecha_recepcion && compra.estado_pedido !== "cancelada" && (
                                            <>
                                                <button type="button" className={`${styles.button} ${styles.buttonGhost} ${styles.buttonSmall}`} onClick={() => onEdit(compra)}>Editar</button>
                                                <button type="button" className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonSmall}`} onClick={() => onReceive(compra)} disabled={!conectado || Boolean(compra._pendiente)} title={!conectado ? SOLO_EN_LINEA : compra._pendiente ? "Espera a que se sincronice el cambio" : undefined}>Recibir</button>
                                            </>
                                        )}
                                        {Number(compra.saldo_pendiente || 0) > 0 && (
                                            <button type="button" className={`${styles.button} ${styles.buttonSecondary} ${styles.buttonSmall}`} onClick={() => onPay(compra)} disabled={!conectado} title={!conectado ? SOLO_EN_LINEA : undefined}>Pagar</button>
                                        )}
                                        {compra.fecha_recepcion && (
                                            <button type="button" className={`${styles.button} ${styles.buttonGhost} ${styles.buttonSmall}`} onClick={() => onReturn(compra)} disabled={!conectado} title={!conectado ? SOLO_EN_LINEA : undefined}>Devolver</button>
                                        )}
                                    </div>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
