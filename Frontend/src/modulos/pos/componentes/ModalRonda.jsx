import { useMemo, useRef, useState } from "react";
import Select from "react-select";
import { CircleMinus, CirclePlus, Coffee, Plus, Trash2 } from "lucide-react";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import { estilosSelect } from "@/compartido/utilidades/estilosSelect";
import { formatMoney } from "@/compartido/utilidades/formato";
import { normalizar } from "@/compartido/utilidades/texto";
import { POS_CONFIG } from "@/modulos/pos/configuracion/pos.configuracion";
import { claveUnica, nombreMesa } from "@/modulos/pos/utilidades/mesas";
import styles from "@/modulos/pos/estilos/ModalRonda.module.scss";
// Mismos adicionales sugeridos del POS ({ descripcion, valor }).
import adicionalesSugeridos from "@/modulos/pos/configuracion/adicionales-sugeridos.json";

const ID_VITRINA = 2;
const MAX_CANTIDAD_ADICIONAL = 999;
const sugeridosConPrecio = adicionalesSugeridos.filter((s) => s.valor != null);
const precioSugerido = (texto) =>
    adicionalesSugeridos.find((s) => s.valor != null && normalizar(s.descripcion) === normalizar(texto))?.valor;

/**
 * Nueva ronda de una mesa. Empieza con los productos, adicionales y cantidades
 * de la última ronda (o, si aún no hay rondas, con los productos de la cuenta
 * actual) para no volver a elegirlos. Lo que se cambie aquí solo afecta a la
 * nueva ronda. Los adicionales (tintos, aromáticas…) no son productos: se suman
 * a la cuenta como adicionales de la caja Principal.
 *
 * Se monta al abrirla: el estado inicial se toma de la mesa en ese momento.
 */
export default function ModalRonda({ mesa, productos, alCerrar, alConfirmar }) {
    const rondas = mesa?.rondas || [];
    const ultima = rondas[rondas.length - 1];
    const base = ultima ? ultima.productos || [] : mesa?.productos || [];
    const baseAdicionales = ultima?.adicionales || [];
    const origen = ultima ? `Basada en la ronda ${ultima.numero}` : base.length ? "Basada en la cuenta actual" : "Primera ronda";

    const catalogo = useMemo(() => new Map(productos.map((p) => [p.id_presentacion, p])), [productos]);

    const [lineas, setLineas] = useState(() =>
        base.map((item) => ({
            id_presentacion: item.id_presentacion,
            id_almacen: item.id_almacen || ID_VITRINA,
            nombre: item.nombre,
            nombre_presentacion: item.nombre_presentacion,
            precio_unitario: item.precio_unitario,
            imagen: item.imagen,
            cantidad: item.cantidad,
        }))
    );
    const [adicionales, setAdicionales] = useState(() =>
        baseAdicionales.map((a) => ({ descripcion: a.descripcion, valor_unitario: Number(a.valor_unitario), cantidad: a.cantidad }))
    );
    const [otro, setOtro] = useState({ descripcion: "", valor: "" });
    const [guardando, setGuardando] = useState(false);
    // Una clave por ventana abierta: si se pulsa dos veces o se reintenta, la ronda no se duplica.
    const clave = useRef(claveUnica()).current;

    // Precio vigente y disponibilidad según el catálogo actual.
    const vista = lineas.map((linea) => {
        const actual = catalogo.get(linea.id_presentacion);
        const precio = actual ? Number(actual.precio_venta) : Number(linea.precio_unitario || 0);
        return { ...linea, precio, noVendible: !actual, subtotal: precio * linea.cantidad };
    });
    const total =
        vista.reduce((suma, l) => suma + l.subtotal, 0) + adicionales.reduce((suma, a) => suma + a.valor_unitario * a.cantidad, 0);
    const cantidad = vista.reduce((suma, l) => suma + l.cantidad, 0) + adicionales.reduce((suma, a) => suma + a.cantidad, 0);
    const hayNoVendibles = vista.some((l) => l.noVendible);
    const vacia = lineas.length === 0 && adicionales.length === 0;

    /** Suma un adicional; si ya está (misma descripción y precio) aumenta su cantidad. */
    const agregarAdicional = (descripcion, valorUnitario) => {
        const texto = descripcion.trim();
        const valor = Number(valorUnitario);
        if (!texto || !(valor > 0)) return;
        setAdicionales((previos) => {
            const indice = previos.findIndex((a) => normalizar(a.descripcion) === normalizar(texto) && a.valor_unitario === valor);
            if (indice >= 0) {
                return previos.map((a, i) => (i === indice ? { ...a, cantidad: Math.min(a.cantidad + 1, MAX_CANTIDAD_ADICIONAL) } : a));
            }
            return [...previos, { descripcion: texto, valor_unitario: valor, cantidad: 1 }];
        });
    };

    const cambiarCantidadAdicional = (indice, nueva) => {
        const valor = Math.max(1, Math.min(MAX_CANTIDAD_ADICIONAL, Math.floor(Number(nueva) || 1)));
        setAdicionales((previos) => previos.map((a, i) => (i === indice ? { ...a, cantidad: valor } : a)));
    };

    const quitarAdicional = (indice) => setAdicionales((previos) => previos.filter((_, i) => i !== indice));

    const cambiarOtro = (descripcion) => {
        // Si escribe o elige un sugerido con precio, se llena el valor.
        const precio = precioSugerido(descripcion);
        setOtro((previo) => ({ descripcion, valor: precio != null ? String(precio) : previo.valor }));
    };

    const agregarOtro = () => {
        if (!otro.descripcion.trim() || !(Number(otro.valor) > 0)) return;
        agregarAdicional(otro.descripcion, otro.valor);
        setOtro({ descripcion: "", valor: "" });
    };

    const cambiarCantidad = (indice, nueva) => {
        const valor = Math.max(1, Math.min(POS_CONFIG.LIMITS.MAX_CANTIDAD_PRODUCTO, Math.floor(Number(nueva) || 1)));
        setLineas((previas) => previas.map((l, i) => (i === indice ? { ...l, cantidad: valor } : l)));
    };

    const quitar = (indice) => setLineas((previas) => previas.filter((_, i) => i !== indice));

    const agregar = (producto) => {
        setLineas((previas) => {
            const indice = previas.findIndex((l) => l.id_presentacion === producto.id_presentacion && l.id_almacen === ID_VITRINA);
            if (indice >= 0) {
                return previas.map((l, i) => (i === indice ? { ...l, cantidad: Math.min(l.cantidad + 1, POS_CONFIG.LIMITS.MAX_CANTIDAD_PRODUCTO) } : l));
            }
            return [
                ...previas,
                {
                    id_presentacion: producto.id_presentacion,
                    id_almacen: ID_VITRINA,
                    nombre: producto.nombre_producto,
                    nombre_presentacion: producto.nombre_presentacion,
                    precio_unitario: Number(producto.precio_venta),
                    imagen: producto.imagen,
                    cantidad: 1,
                },
            ];
        });
    };

    const confirmar = async () => {
        if (vacia || hayNoVendibles || guardando) return;
        setGuardando(true);
        try {
            await alConfirmar({
                clave,
                productos: lineas.map((l) => ({ id_presentacion: l.id_presentacion, cantidad: l.cantidad, id_almacen: l.id_almacen })),
                adicionales: adicionales.map((a) => ({ descripcion: a.descripcion, valor_unitario: a.valor_unitario, cantidad: a.cantidad })),
            });
        } finally {
            setGuardando(false);
        }
    };

    const opciones = productos.map((p) => ({
        value: p.id_presentacion,
        label: `${p.nombre} — ${formatMoney(p.precio_venta)}`,
        producto: p,
    }));

    const filtrar = (opcion, texto) => {
        const termino = normalizar(texto);
        if (!termino) return true;
        return normalizar(opcion.label).includes(termino) || String(opcion.data.producto.codigo_barras || "").includes(texto.trim());
    };

    return (
        <Modal
            titulo={`Agregar ronda · ${nombreMesa(mesa)}`}
            subtitulo={`${origen}. Ronda ${rondas.length + 1}.`}
            alCerrar={alCerrar}
            bloqueado={guardando}
            ancho="grande"
            pie={
                <div className={styles.pie}>
                    <div className={styles.totalRonda}>
                        <span>{cantidad} {cantidad === 1 ? "artículo" : "artículos"}</span>
                        <strong>{formatMoney(total)}</strong>
                    </div>
                    <div className={styles.botonesPie}>
                        <button type="button" className={ui.boton} onClick={alCerrar} disabled={guardando}>
                            Cancelar
                        </button>
                        <button
                            type="button"
                            className={`${ui.boton} ${ui.primario}`}
                            onClick={confirmar}
                            disabled={vacia || hayNoVendibles || guardando}
                        >
                            {guardando ? "Guardando…" : "Guardar ronda"}
                        </button>
                    </div>
                </div>
            }
        >
            <div className={styles.buscador}>
                <Select
                    options={opciones}
                    value={null}
                    onChange={(opcion) => opcion && agregar(opcion.producto)}
                    filterOption={filtrar}
                    placeholder="Agregar otro producto…"
                    noOptionsMessage={() => "Sin resultados"}
                    classNamePrefix="react-select"
                    styles={estilosSelect}
                    menuPortalTarget={document.body}
                />
            </div>

            {hayNoVendibles && (
                <p className={ui.aviso}>Hay productos que ya no se venden o están inactivos. Quítalos para guardar la ronda.</p>
            )}

            {vacia ? (
                <p className={styles.vacia}>La ronda está vacía. Busca los productos que pidió la mesa o agrega un adicional.</p>
            ) : vista.length === 0 ? null : (
                <ul className={styles.lineas}>
                    {vista.map((linea, indice) => (
                        <li key={`${linea.id_presentacion}-${linea.id_almacen}`} className={linea.noVendible ? styles.noVendible : undefined}>
                            <div className={styles.imagen}>
                                <ImagenPrevia src={linea.imagen} alt={linea.nombre_presentacion} zoom={false} />
                            </div>

                            <div className={styles.nombre}>
                                <strong>{linea.nombre}</strong>
                                <span>
                                    {linea.nombre_presentacion} · {formatMoney(linea.precio)}
                                    {linea.id_almacen === 1 ? " · Bodega" : ""}
                                </span>
                            </div>

                            <div className={styles.cantidad}>
                                <button type="button" onClick={() => (linea.cantidad > 1 ? cambiarCantidad(indice, linea.cantidad - 1) : quitar(indice))} aria-label="Restar uno">
                                    <CircleMinus />
                                </button>
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    max={POS_CONFIG.LIMITS.MAX_CANTIDAD_PRODUCTO}
                                    value={linea.cantidad}
                                    onChange={(e) => cambiarCantidad(indice, e.target.value)}
                                    aria-label="Cantidad"
                                />
                                <button type="button" onClick={() => cambiarCantidad(indice, linea.cantidad + 1)} aria-label="Sumar uno">
                                    <CirclePlus />
                                </button>
                            </div>

                            <div className={styles.subtotal}>{formatMoney(linea.subtotal)}</div>

                            <button type="button" className={styles.quitar} onClick={() => quitar(indice)} aria-label="Quitar de la ronda">
                                <Trash2 />
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            {/* ADICIONALES DE LA RONDA */}
            <section className={styles.adicionales}>
                <h4>
                    <Coffee size={18} /> Adicionales
                </h4>
                <div className={styles.chips}>
                    {sugeridosConPrecio.map((s) => (
                        <button key={s.descripcion} type="button" className={styles.chip} onClick={() => agregarAdicional(s.descripcion, s.valor)}>
                            <Plus size={14} /> {s.descripcion} <small>{formatMoney(s.valor)}</small>
                        </button>
                    ))}
                </div>
                <div className={styles.otroAdicional}>
                    <input
                        type="text"
                        maxLength={200}
                        placeholder="Otro adicional (ej.: hielo)"
                        value={otro.descripcion}
                        onChange={(e) => cambiarOtro(e.target.value)}
                        list="adicionalesRonda"
                        aria-label="Descripción del adicional"
                    />
                    <datalist id="adicionalesRonda">
                        {adicionalesSugeridos.map((s) => (
                            <option key={s.descripcion} value={s.descripcion} />
                        ))}
                    </datalist>
                    <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        placeholder="Valor"
                        value={otro.valor}
                        onChange={(e) => setOtro((previo) => ({ ...previo, valor: e.target.value }))}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                e.stopPropagation();
                                agregarOtro();
                            }
                        }}
                        aria-label="Valor unitario del adicional"
                    />
                    <button
                        type="button"
                        className={`${ui.boton} ${ui.pequeno}`}
                        onClick={agregarOtro}
                        disabled={!otro.descripcion.trim() || !(Number(otro.valor) > 0)}
                    >
                        <Plus size={16} /> Agregar
                    </button>
                </div>

                {adicionales.length > 0 && (
                    <ul className={styles.lineas}>
                        {adicionales.map((adicional, indice) => (
                            <li key={`${adicional.descripcion}-${adicional.valor_unitario}`}>
                                <div className={`${styles.imagen} ${styles.iconoAdicional}`}>
                                    <Coffee />
                                </div>
                                <div className={styles.nombre}>
                                    <strong>{adicional.descripcion}</strong>
                                    <span>Adicional · {formatMoney(adicional.valor_unitario)}</span>
                                </div>
                                <div className={styles.cantidad}>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            adicional.cantidad > 1 ? cambiarCantidadAdicional(indice, adicional.cantidad - 1) : quitarAdicional(indice)
                                        }
                                        aria-label="Restar uno"
                                    >
                                        <CircleMinus />
                                    </button>
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min={1}
                                        max={MAX_CANTIDAD_ADICIONAL}
                                        value={adicional.cantidad}
                                        onChange={(e) => cambiarCantidadAdicional(indice, e.target.value)}
                                        aria-label="Cantidad"
                                    />
                                    <button type="button" onClick={() => cambiarCantidadAdicional(indice, adicional.cantidad + 1)} aria-label="Sumar uno">
                                        <CirclePlus />
                                    </button>
                                </div>
                                <div className={styles.subtotal}>{formatMoney(adicional.valor_unitario * adicional.cantidad)}</div>
                                <button type="button" className={styles.quitar} onClick={() => quitarAdicional(indice)} aria-label="Quitar de la ronda">
                                    <Trash2 />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </Modal>
    );
}
