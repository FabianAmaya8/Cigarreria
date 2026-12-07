import { Link, useParams } from "react-router-dom";
import { Dice5, PackagePlus, Smartphone } from "lucide-react";
import Etiqueta from "@/compartido/ui/Etiqueta";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha, formatoFechaHora } from "@/compartido/utilidades/fechas";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import styles from "@/modulos/deudas/estilos/Deudas.module.scss";
import useDetalleDeuda from "@/modulos/deudas/hooks/useDetalleDeuda";
import FormularioAbono from "@/modulos/deudas/componentes/FormularioAbono";
import Progreso from "@/modulos/deudas/componentes/Progreso";
import { abonado, estadoDeuda, iniciales, textoAntiguedad } from "@/modulos/deudas/utilidades/deudas";

const CONCEPTOS = {
    recarga: { texto: "Recarga", Icono: Smartphone },
    chance: { texto: "Chance", Icono: Dice5 },
    adicional: { texto: "Adicional", Icono: PackagePlus },
};

/**
 * Detalle de una deuda: saldo destacado, progreso de pago, productos y
 * conceptos, historial de abonos y (para el personal) el formulario de abono.
 */
export default function PaginaDetalleDeuda() {
    const { id } = useParams();
    const { user } = useSesion();
    const { data: deuda, isLoading, error } = useDetalleDeuda(id);
    const esPersonal = user?.rol === 1 || user?.rol === 2;

    if (isLoading) return <Cargando />;
    if (error) {
        return (
            <MensajeError
                msg={error?.estado === 403 ? "No autorizado para ver esta deuda" : error?.estado === 404 ? "La deuda no existe" : "Ocurrió un error al cargar los detalles"}
            />
        );
    }
    if (!deuda) return null;

    const estado = estadoDeuda(deuda.estado);
    const saldo = Number(deuda.saldo || 0);
    const abonos = deuda.abonos || [];
    const totalProductos = (deuda.detalles || []).reduce((s, d) => s + Number(d.subtotal || 0), 0);
    const totalConceptos = (deuda.conceptos || []).reduce((s, c) => s + Number(c.valor || 0), 0);
    const cantidadProductos = (deuda.detalles || []).reduce((s, d) => s + Number(d.cantidad || 0), 0);

    return (
        <main className={styles.contenedor}>
            <Link to="/deudas" className={styles.volver}>
                <i className="bx bx-arrow-back" aria-hidden="true" /> Volver a deudas
            </Link>

            {/* ENCABEZADO */}
            <section className={styles.hero}>
                <div className={styles.heroCliente}>
                    <span className={`${styles.avatar} ${styles.avatarGrande}`}>{iniciales(deuda.usuario_nombre)}</span>
                    <div>
                        <h2>{deuda.usuario_nombre}</h2>
                        <p>
                            @{deuda.usuario_usuario} · Deuda #{deuda.id_deuda}
                        </p>
                        <Etiqueta tipo={estado.tipo} icono={estado.icono}>
                            {estado.texto}
                        </Etiqueta>
                    </div>
                </div>
                <div className={styles.heroSaldo}>
                    <span>Saldo pendiente</span>
                    <strong>{formatMoney(saldo)}</strong>
                </div>
                <div className={styles.heroDatos}>
                    <div>
                        <span>Total original</span>
                        <strong>{formatMoney(deuda.total)}</strong>
                    </div>
                    <div>
                        <span>Abonado</span>
                        <strong>{formatMoney(abonado(deuda))}</strong>
                    </div>
                    <div>
                        <span>Fecha</span>
                        <strong>{formatoFecha(deuda.fecha)}</strong>
                    </div>
                    <div>
                        <span>Antigüedad</span>
                        <strong>{textoAntiguedad(deuda.fecha)}</strong>
                    </div>
                </div>
                <Progreso deuda={deuda} className={styles.heroProgreso} />
            </section>

            <div className={styles.columnas}>
                <div className={styles.contenedor}>
                    {deuda.observaciones && (
                        <p className={styles.observacion}>
                            <i className="bx bx-note" aria-hidden="true" />
                            {deuda.observaciones}
                        </p>
                    )}

                    {/* PRODUCTOS */}
                    {deuda.detalles?.length > 0 && (
                        <section className={styles.bloque}>
                            <h3>
                                Productos <small>{cantidadProductos} unid.</small>
                            </h3>
                            <ul className={styles.lineas}>
                                {deuda.detalles.map((detalle) => (
                                    <li key={detalle.id_detalle_deuda}>
                                        <span className={styles.miniatura}>
                                            <ImagenPrevia
                                                src={detalle.presentacion?.imagen}
                                                alt={detalle.producto.nombre}
                                                fallback={<i className="bx bx-package" aria-hidden="true" />}
                                            />
                                        </span>
                                        <div className={styles.lineaInfo}>
                                            <strong>{detalle.producto.nombre}</strong>
                                            <span>
                                                {detalle.presentacion ? `${detalle.presentacion.nombre} · ` : ""}
                                                {detalle.cantidad} × {formatMoney(detalle.precio_unitario)}
                                            </span>
                                        </div>
                                        <span className={styles.lineaTotal}>{formatMoney(detalle.subtotal)}</span>
                                    </li>
                                ))}
                            </ul>
                            {deuda.conceptos?.length > 0 && (
                                <div className={styles.totalLineas}>
                                    <span>Subtotal productos</span>
                                    <span>{formatMoney(totalProductos)}</span>
                                </div>
                            )}
                        </section>
                    )}

                    {/* RECARGAS, CHANCE Y ADICIONALES */}
                    {deuda.conceptos?.length > 0 && (
                        <section className={styles.bloque}>
                            <h3>Otros conceptos</h3>
                            <ul className={styles.lineas}>
                                {deuda.conceptos.map((c) => {
                                    const concepto = CONCEPTOS[c.tipo] || CONCEPTOS.adicional;
                                    return (
                                        <li key={c.id_concepto}>
                                            <span className={styles.miniatura}>
                                                <concepto.Icono size={22} />
                                            </span>
                                            <div className={styles.lineaInfo}>
                                                <strong>{concepto.texto}</strong>
                                                {c.descripcion && <span>{c.descripcion}</span>}
                                            </div>
                                            <span className={styles.lineaTotal}>{formatMoney(c.valor)}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                            {deuda.detalles?.length > 0 && (
                                <div className={styles.totalLineas}>
                                    <span>Subtotal conceptos</span>
                                    <span>{formatMoney(totalConceptos)}</span>
                                </div>
                            )}
                        </section>
                    )}

                    <section className={styles.bloque}>
                        <div className={styles.totalLineas}>
                            <span>Total de la deuda</span>
                            <strong>{formatMoney(deuda.total)}</strong>
                        </div>
                    </section>
                </div>

                <aside className={styles.columnaLateral}>
                    {esPersonal &&
                        (saldo > 0 ? (
                            <FormularioAbono deuda={deuda} />
                        ) : (
                            <section className={styles.bloque}>
                                <p className={styles.pagadaAviso}>
                                    <i className="bx bx-check-circle" aria-hidden="true" />
                                    Deuda pagada por completo.
                                </p>
                            </section>
                        ))}

                    {/* HISTORIAL DE ABONOS */}
                    <section className={styles.bloque}>
                        <h3>
                            Historial de abonos <small>{abonos.filter((a) => a.tipo !== "vuelto").length}</small>
                        </h3>
                        {abonos.length === 0 ? (
                            <p className={styles.observacion}>Aún no hay abonos.</p>
                        ) : (
                            <ol className={styles.historial}>
                                {abonos.map((a) => (
                                    <li key={a.id_pago} className={a.tipo === "vuelto" ? styles.vuelto : undefined}>
                                        <div>
                                            <span>{a.tipo === "vuelto" ? "Vueltas entregadas" : `Abono · ${a.metodo}`}</span>
                                            <small>
                                                {formatoFechaHora(a.fecha)}
                                                {a.usuario_nombre ? ` · ${a.usuario_nombre}` : ""}
                                            </small>
                                            {a.observaciones && <small>{a.observaciones}</small>}
                                        </div>
                                        <b>
                                            {a.tipo === "vuelto" ? "−" : "+"}
                                            {formatMoney(a.monto)}
                                        </b>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </section>
                </aside>
            </div>
        </main>
    );
}
