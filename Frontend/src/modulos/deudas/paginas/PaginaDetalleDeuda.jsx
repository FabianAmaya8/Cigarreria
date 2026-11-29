import stylesDeuda from "@/modulos/deudas/estilos/Deudas.module.scss";
import useDetalleDeuda from "@/modulos/deudas/hooks/useDetalleDeuda";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { useParams } from "react-router-dom";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import FormularioAbono from "@/modulos/deudas/componentes/FormularioAbono";

const NOMBRE_CONCEPTO = { recarga: "Recarga", chance: "Chance", adicional: "Adicional" };

export default function PaginaDetalleDeuda() {
    const { id } = useParams();
    const { user } = useSesion();
    const { data: deuda, isLoading, error } = useDetalleDeuda(id);
    const esPersonal = user?.rol === 1 || user?.rol === 2;

    const msgError = error?.estado === 403
        ? "No autorizado para ver esta deuda"
        : "Ocurrió un error al cargar los detalles";

    return (
        <main className={`${stylesDeuda.Container}`}>
            <h2>Detalles de deuda</h2>

            {isLoading && <Cargando />}
            {error && <MensajeError msg={msgError} errorCode={error} />}

            {deuda && (
                <>
                    <div className={stylesDeuda.Cabecera}>
                        <p><b>ID Deuda:</b> {deuda.id_deuda}</p>
                        <p><b>Cliente:</b> {deuda.usuario_nombre} ({deuda.usuario_usuario})</p>
                        <p><b>Fecha:</b> {formatoFechaHora(deuda.fecha)}</p>
                        <p><b>Estado:</b> {deuda.estado}</p>
                        {deuda.observaciones && <p><b>Obs:</b> {deuda.observaciones}</p>}
                        <p><b>Total original:</b> {formatMoney(deuda.total)}</p>
                        <p><b>Saldo pendiente:</b> {formatMoney(deuda.saldo)}</p>
                    </div>

                    {esPersonal && Number(deuda.saldo) > 0 && <FormularioAbono deuda={deuda} />}

                    {/* Productos */}
                    <div className={stylesDeuda.Deudas}>
                        {deuda.detalles.map((detalle) => (
                            <div key={detalle.id_detalle_deuda} className={stylesDeuda.Deuda}>
                                <div className={stylesDeuda.Detalles}>
                                    <p>
                                        <b>{detalle.producto.nombre}</b>
                                        {detalle.presentacion ? ` · ${detalle.presentacion.nombre}` : ""}
                                    </p>
                                    <p>Cantidad: <b>{detalle.cantidad}</b></p>
                                    <p>Precio unitario: {formatMoney(detalle.precio_unitario)}</p>
                                    <p>Subtotal: <b>{formatMoney(detalle.subtotal)}</b></p>
                                </div>
                                <div className={stylesDeuda.Imagen}>
                                    <ImagenPrevia
                                        src={detalle.presentacion?.imagen}
                                        alt={detalle.producto.nombre}
                                        fallback={<i className="bx bx-image"></i>}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Recargas, chance y adicionales */}
                    {deuda.conceptos?.length > 0 && (
                        <section className={stylesDeuda.Abono}>
                            <h3>Otros conceptos</h3>
                            {deuda.conceptos.map((c) => (
                                <p key={c.id_concepto}>
                                    {NOMBRE_CONCEPTO[c.tipo]}{c.descripcion ? ` · ${c.descripcion}` : ""}: <b>{formatMoney(c.valor)}</b>
                                </p>
                            ))}
                        </section>
                    )}

                    {/* Historial de abonos */}
                    <section className={stylesDeuda.Abono}>
                        <h3>Historial de abonos</h3>
                        {!deuda.abonos?.length && <p>Sin abonos registrados.</p>}
                        {deuda.abonos?.map((a) => (
                            <p key={a.id_pago}>
                                {formatoFechaHora(a.fecha)} · {a.metodo} ·{" "}
                                {a.tipo === "vuelto" ? "Vueltas entregadas" : "Abono"}: <b>{formatMoney(a.monto)}</b>
                                {a.usuario_nombre ? ` · ${a.usuario_nombre}` : ""}
                                {a.observaciones ? ` · ${a.observaciones}` : ""}
                            </p>
                        ))}
                    </section>
                </>
            )}
        </main>
    );
}
