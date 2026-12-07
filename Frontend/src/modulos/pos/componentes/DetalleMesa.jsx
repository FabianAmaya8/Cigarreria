import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, BookUser, Clock, Coffee, CreditCard, Dice5, HandCoins, PackagePlus, Pencil, Plus, Receipt, Smartphone } from "lucide-react";
import ui from "@/compartido/ui/controles.module.scss";
import Etiqueta from "@/compartido/ui/Etiqueta";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoHora } from "@/compartido/utilidades/fechas";
import { tiempoTranscurrido } from "@/modulos/pos/utilidades/mesas";
import styles from "@/modulos/pos/estilos/PaginaMesas.module.scss";

const CONCEPTOS = [
    { lista: "recargas", texto: "Recarga", icono: Smartphone },
    { lista: "chance", texto: "Chance", icono: Dice5 },
    { lista: "adicionales", texto: "Adicional", icono: PackagePlus },
];

const claveLinea = (p) => `${p.id_presentacion}-${p.id_almacen}`;

/**
 * Información de una mesa: total, tiempos, historial de rondas (la más reciente
 * arriba) y la cuenta actual, que es lo que se cobra: productos de las rondas
 * más lo agregado directamente desde el POS, y recargas, chance y adicionales.
 * `marca` (última actividad del listado) vuelve a cargar la mesa cuando otro
 * dispositivo la modifica.
 */
export default function DetalleMesa({ consulta, marca, ahora, onVolver, onAgregarRonda, onApodo, onCobrar, onAbonar, onDeuda }) {
    const navigate = useNavigate();
    const { data: mesa, isLoading, error, refetch } = consulta;

    useEffect(() => {
        refetch();
    }, [marca, refetch]);

    const rondas = useMemo(() => [...(mesa?.rondas || [])].reverse(), [mesa]);
    const cuenta = useMemo(() => armarCuenta(mesa), [mesa]);

    if (isLoading) return <Cargando />;
    if (error) return <MensajeError msg={error.message} />;
    if (!mesa) return null;

    const ocupada = cuenta.cantidadItems > 0 || cuenta.conceptos.length > 0 || rondas.length > 0 || Boolean(mesa.apodo);
    const ultima = rondas[0];
    const hayCuenta = cuenta.lineas.length > 0 || cuenta.conceptos.length > 0;
    const abonos = [...(mesa.abonos || [])].reverse();
    const totalAbonado = abonos.reduce((s, a) => s + Number(a.total || 0), 0);

    return (
        <div className={styles.detalle}>
            <header className={styles.detalleCabecera}>
                <button type="button" className={`${ui.boton} ${ui.icono} ${styles.volver}`} onClick={onVolver} aria-label="Volver a las mesas">
                    <ArrowLeft size={20} />
                </button>
                <div>
                    <h3>
                        Mesa {mesa.id_mesa}
                        {mesa.apodo && <span> · {mesa.apodo}</span>}
                    </h3>
                    <Etiqueta tipo={ocupada ? "aviso" : "exito"}>{ocupada ? "Ocupada" : "Disponible"}</Etiqueta>
                </div>
                <button type="button" className={`${ui.boton} ${ui.pequeno}`} onClick={onApodo}>
                    <Pencil size={14} /> Apodo
                </button>
            </header>

            {/* TOTAL DESTACADO */}
            <section className={styles.heroTotal}>
                <span className={styles.heroEtiqueta}>{totalAbonado > 0 ? "Pendiente por cobrar" : "Total de la mesa"}</span>
                <strong className={styles.heroValor}>{formatMoney(mesa.total)}</strong>
                <span className={styles.heroDatos}>
                    {cuenta.cantidadItems} productos · {rondas.length} {rondas.length === 1 ? "ronda" : "rondas"}
                    {totalAbonado > 0 && ` · ya abonado ${formatMoney(totalAbonado)}`}
                </span>
            </section>

            {ocupada && (
                <div className={styles.tiempos}>
                    <div className={styles.tiempoChip}>
                        <Clock size={18} />
                        <div>
                            <span>Abierta hace</span>
                            <strong>{tiempoTranscurrido(mesa.fecha_creacion, ahora)}</strong>
                            <small>desde las {formatoHora(mesa.fecha_creacion)}</small>
                        </div>
                    </div>
                    <div className={styles.tiempoChip}>
                        <Clock size={18} />
                        <div>
                            <span>Última ronda</span>
                            <strong>{ultima ? `hace ${tiempoTranscurrido(ultima.created_at, ahora)}` : "—"}</strong>
                            {ultima && <small>a las {formatoHora(ultima.created_at)}</small>}
                        </div>
                    </div>
                </div>
            )}

            <div className={styles.detalleAcciones}>
                <button type="button" className={`${ui.boton} ${ui.primario} ${styles.botonGrande}`} onClick={onAgregarRonda}>
                    <Plus size={20} /> Agregar ronda
                </button>
                <button
                    type="button"
                    className={`${ui.boton} ${styles.botonGrande}`}
                    onClick={() => navigate(`/pos?mesa=${mesa.id_mesa}`)}
                    disabled={!ocupada}
                    title="Abrir la mesa en el POS para agregar productos sueltos, recargas o chance"
                >
                    <CreditCard size={20} /> Ir al POS
                </button>
            </div>

            {/* COBRO: mismas modales y reglas del POS */}
            {hayCuenta && (
                <div className={styles.accionesCobro}>
                    <button type="button" className={`${ui.boton} ${styles.botonCobrar}`} onClick={onCobrar}>
                        <Receipt size={20} />
                        <span>
                            Cobrar todo <small>{formatMoney(mesa.total)}</small>
                        </span>
                    </button>
                    <button type="button" className={ui.boton} onClick={onAbonar} title="Pagar solo algunos productos; el resto sigue en la mesa">
                        <HandCoins size={20} />
                        <span>Abonar</span>
                    </button>
                    <button type="button" className={ui.boton} onClick={onDeuda}>
                        <BookUser size={20} />
                        <span>Deuda</span>
                    </button>
                </div>
            )}

            {/* RONDAS */}
            <section className={styles.bloque}>
                <h4>Rondas ({rondas.length})</h4>
                {rondas.length === 0 ? (
                    <p className={styles.sinDatos}>Aún no hay rondas registradas.</p>
                ) : (
                    <ol className={styles.rondas}>
                        {rondas.map((ronda) => (
                            <li key={ronda.id_ronda} className={styles.ronda}>
                                <div className={styles.rondaCabecera}>
                                    <span className={styles.rondaNumero}>Ronda {ronda.numero}</span>
                                    <span className={styles.rondaHora}>
                                        <Clock size={16} />
                                        <strong>{formatoHora(ronda.created_at)}</strong>
                                        <em>hace {tiempoTranscurrido(ronda.created_at, ahora)}</em>
                                    </span>
                                </div>
                                <ul className={styles.rondaLineas}>
                                    {ronda.productos.map((p) => (
                                        <li key={claveLinea(p)}>
                                            <Miniatura src={p.imagen} alt={p.nombre_presentacion} />
                                            <span className={styles.rondaNombre}>
                                                <b>{p.cantidad} ×</b> {p.nombre} <small>· {p.nombre_presentacion}</small>
                                            </span>
                                            <span>{formatMoney(p.subtotal)}</span>
                                        </li>
                                    ))}
                                    {(ronda.adicionales || []).map((a, indice) => (
                                        <li key={`adicional-${indice}`}>
                                            <span className={`${styles.miniatura} ${styles.miniaturaIcono}`}>
                                                <Coffee size={20} />
                                            </span>
                                            <span className={styles.rondaNombre}>
                                                <b>{a.cantidad} ×</b> {a.descripcion} <small>· adicional</small>
                                            </span>
                                            <span>{formatMoney(a.subtotal)}</span>
                                        </li>
                                    ))}
                                </ul>
                                <div className={styles.rondaTotal}>
                                    <span>{ronda.cantidad_items} prod.</span>
                                    <strong>{formatMoney(ronda.total)}</strong>
                                </div>
                            </li>
                        ))}
                    </ol>
                )}
            </section>

            {/* ABONOS PARCIALES */}
            {abonos.length > 0 && (
                <section className={styles.bloque}>
                    <h4>
                        Abonos ({abonos.length}) · {formatMoney(totalAbonado)}
                    </h4>
                    <ol className={styles.abonos}>
                        {abonos.map((abono) => (
                            <li key={abono.id_venta}>
                                <div>
                                    <strong>Venta #{abono.id_venta}</strong>
                                    <small>
                                        {formatoHora(abono.fecha)} ·{" "}
                                        {[
                                            ...(abono.productos || []).map((p) => `${p.cantidad} × ${p.nombre}`),
                                            ...(abono.conceptos || []).map((c) => c.descripcion || c.tipo),
                                        ].join(", ")}
                                    </small>
                                </div>
                                <b>{formatMoney(abono.total)}</b>
                            </li>
                        ))}
                    </ol>
                </section>
            )}

            {/* CUENTA ACTUAL */}
            {hayCuenta && (
                <section className={styles.cuentaTarjeta}>
                    <header className={styles.cuentaCabecera}>
                        <h4>Cuenta actual</h4>
                        <p>Todo lo que se cobrará: rondas y lo agregado desde el POS.</p>
                    </header>

                    {cuenta.lineas.length > 0 && (
                        <ul className={styles.cuentaLineas}>
                            {cuenta.lineas.map((linea) => (
                                <li key={claveLinea(linea)}>
                                    <Miniatura src={linea.imagen} alt={linea.nombre_presentacion} />
                                    <div className={styles.cuentaInfo}>
                                        <strong>{linea.nombre}</strong>
                                        <span>
                                            {linea.nombre_presentacion}
                                            {linea.id_almacen === 1 ? " · Bodega" : ""}
                                        </span>
                                        <span className={styles.cuentaPrecio}>
                                            {linea.cantidad} × {formatMoney(linea.precio_unitario)}
                                        </span>
                                        <OrigenLinea linea={linea} />
                                    </div>
                                    <strong className={styles.cuentaSubtotal}>{formatMoney(linea.subtotal)}</strong>
                                </li>
                            ))}
                        </ul>
                    )}

                    {cuenta.conceptos.length > 0 && (
                        <ul className={styles.cuentaConceptos}>
                            {cuenta.conceptos.map((concepto) => (
                                <li key={concepto.clave}>
                                    <span className={styles.conceptoIcono}>
                                        <concepto.Icono size={18} />
                                    </span>
                                    <span className={styles.cuentaInfo}>
                                        <strong>{concepto.texto}</strong>
                                        {concepto.descripcion && <span>{concepto.descripcion}</span>}
                                        {concepto.lista === "adicionales" && (
                                            <span className={styles.origen}>
                                                {concepto.ronda ? (
                                                    <span className={styles.origenRonda}>En la ronda {concepto.ronda}</span>
                                                ) : (
                                                    <span className={styles.origenPos}>Agregado desde el POS</span>
                                                )}
                                            </span>
                                        )}
                                    </span>
                                    <strong className={styles.cuentaSubtotal}>{formatMoney(concepto.valor)}</strong>
                                </li>
                            ))}
                        </ul>
                    )}

                    <dl className={styles.cuentaResumen}>
                        {cuenta.subtotales.map(({ texto, valor }) => (
                            <div key={texto}>
                                <dt>{texto}</dt>
                                <dd>{formatMoney(valor)}</dd>
                            </div>
                        ))}
                        <div className={styles.cuentaTotal}>
                            <dt>Total</dt>
                            <dd>{formatMoney(mesa.total)}</dd>
                        </div>
                    </dl>
                </section>
            )}
        </div>
    );
}

function Miniatura({ src, alt, pequena }) {
    return (
        <span className={pequena ? styles.miniaturaPequena : styles.miniatura}>
            <ImagenPrevia src={src} alt={alt} zoom={!pequena} fallback={<i className="bx bx-package" aria-hidden="true" />} />
        </span>
    );
}

/** De dónde salió cada producto: rondas, POS o ambos, y lo ya pagado en abonos. */
function OrigenLinea({ linea }) {
    const { enRondas, desdePos, pagado } = linea;
    return (
        <span className={styles.origen}>
            {pagado > 0 && <span className={styles.origenPagado}>{pagado} ya pagadas</span>}
            {enRondas > 0 && <span className={styles.origenRonda}>{enRondas} en rondas</span>}
            {enRondas === 0 && <span className={styles.origenPos}>Agregado desde el POS</span>}
            {enRondas > 0 && desdePos > 0 && <span className={styles.origenPos}>+{desdePos} desde el POS</span>}
            {desdePos < 0 && <span className={styles.origenAjuste}>{desdePos} ajustado en el POS</span>}
        </span>
    );
}

/**
 * Cuenta consolidada de la mesa: cada producto con cuántas unidades vienen de
 * las rondas y cuántas se agregaron (o quitaron) desde el POS, los conceptos
 * y los subtotales por tipo.
 */
function armarCuenta(mesa) {
    if (!mesa) return { lineas: [], conceptos: [], subtotales: [], cantidadItems: 0 };

    const porRondas = new Map();
    (mesa.rondas || []).forEach((ronda) =>
        ronda.productos.forEach((p) => porRondas.set(claveLinea(p), (porRondas.get(claveLinea(p)) || 0) + p.cantidad))
    );

    // Unidades que ya salieron de la mesa en abonos parciales.
    const pagadas = new Map();
    (mesa.abonos || []).forEach((abono) =>
        (abono.productos || []).forEach((p) => pagadas.set(claveLinea(p), (pagadas.get(claveLinea(p)) || 0) + p.cantidad))
    );

    const lineas = (mesa.productos || []).map((p) => {
        const enRondas = porRondas.get(claveLinea(p)) || 0;
        const pagado = pagadas.get(claveLinea(p)) || 0;
        return { ...p, enRondas, pagado, desdePos: p.cantidad + pagado - enRondas };
    });

    const conceptos = CONCEPTOS.flatMap(({ lista, texto, icono }) =>
        (mesa[lista] || []).map((c, indice) => ({
            clave: `${lista}-${indice}`,
            lista,
            ronda: c.ronda,
            texto,
            descripcion: c.descripcion,
            valor: Number(c.valor || 0),
            Icono: icono,
        }))
    );

    const sumar = (lista) => (mesa[lista] || []).reduce((s, c) => s + Number(c.valor || 0), 0);
    const totalProductos = lineas.reduce((s, l) => s + Number(l.subtotal || 0), 0);
    const subtotales = [
        { texto: "Productos", valor: totalProductos },
        { texto: "Recargas", valor: sumar("recargas") },
        { texto: "Chance", valor: sumar("chance") },
        { texto: "Adicionales", valor: sumar("adicionales") },
    ].filter((s) => s.valor > 0);

    return {
        lineas,
        conceptos,
        // Con un solo tipo, el subtotal repetiría el total.
        subtotales: subtotales.length > 1 ? subtotales : [],
        cantidadItems: lineas.reduce((s, l) => s + l.cantidad, 0),
    };
}
