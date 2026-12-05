import { useMemo, useState } from "react";
import { FaRegFolderOpen, FaRegImage, FaTag, FaTableColumns, FaMugHot, FaMagnifyingGlass } from "react-icons/fa6";
import styles from "@/modulos/cierre-dia/estilos/CierreDia.module.scss";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import { formatMoney } from "@/compartido/utilidades/formato";
import { normalizar } from "@/compartido/utilidades/texto";

const VISTAS = [
    { id: "producto", texto: "Producto", icono: FaRegImage, buscar: "Buscar producto, presentación o marca" },
    { id: "marca", texto: "Marca", icono: FaTag, buscar: "Buscar marca" },
    { id: "categoria", texto: "Categoría", icono: FaTableColumns, buscar: "Buscar categoría" },
    { id: "adicional", texto: "Adicionales", icono: FaMugHot, buscar: "Buscar adicional" },
];

/**
 * Producto: la API trae una fila por producto + presentación. Con
 * `porPresentacion` en falso se juntan las presentaciones de cada producto y la
 * cantidad se muestra por presentación (no se suman unidades distintas).
 */
function agruparPorProducto(filas) {
    const grupos = new Map();
    filas.forEach((fila) => {
        const grupo = grupos.get(fila.id_producto) || {
            ...fila,
            presentacion: null,
            total: 0,
            cantidad: 0,
            desglose: [],
        };
        grupo.total += Number(fila.total || 0);
        grupo.desglose.push(`${fila.cantidad} ${fila.presentacion || "unid."}`);
        grupos.set(fila.id_producto, grupo);
    });
    return [...grupos.values()].sort((a, b) => b.total - a.total);
}

/** Texto en el que busca cada vista. */
const textoBusqueda = {
    producto: (i) => `${i.producto} ${i.presentacion || ""} ${i.marca || ""}`,
    marca: (i) => i.marca,
    categoria: (i) => i.categoria,
    adicional: (i) => i.descripcion,
};

export default function ResumenVentas({ ventas: data }) {
    const [vista, setVista] = useState("producto");
    const [busqueda, setBusqueda] = useState("");
    const [porPresentacion, setPorPresentacion] = useState(false);

    const {
        ventas_por_producto = [],
        ventas_por_marca = [],
        ventas_por_categoria = [],
        ventas_por_adicional = [],
    } = data;

    const listas = useMemo(
        () => ({
            producto: porPresentacion ? ventas_por_producto : agruparPorProducto(ventas_por_producto),
            marca: ventas_por_marca,
            categoria: ventas_por_categoria,
            adicional: ventas_por_adicional,
        }),
        [porPresentacion, ventas_por_producto, ventas_por_marca, ventas_por_categoria, ventas_por_adicional]
    );

    const actual = VISTAS.find((v) => v.id === vista);
    const todos = listas[vista];
    const termino = normalizar(busqueda.trim());
    const items = termino ? todos.filter((i) => normalizar(textoBusqueda[vista](i) || "").includes(termino)) : todos;
    const totalVista = todos.reduce((acc, v) => acc + Number(v.total || 0), 0);
    const totalFiltrado = items.reduce((acc, v) => acc + Number(v.total || 0), 0);

    const cambiarVista = (id) => {
        setVista(id);
        setBusqueda("");
    };

    return (
        <section className={styles.containerCart}>
            <header className={styles.sectionHeader}>
                <div>
                    <span className={styles.sectionKicker}>Análisis del cierre</span>
                    <h3>Ventas por {actual.texto.toLowerCase()}</h3>
                </div>
                <div className={styles.totalesVentas}>
                    <span className={styles.total}>{formatMoney(termino ? totalFiltrado : totalVista)}</span>
                    {termino && <small>de {formatMoney(totalVista)}</small>}
                </div>
            </header>

            <div className={styles.buttons}>
                {VISTAS.map((v) => (
                    <button key={v.id} type="button" className={vista === v.id ? styles.active : ""} onClick={() => cambiarVista(v.id)}>
                        <v.icono />
                        {v.texto}
                        <small className={styles.contadorVista}>{listas[v.id].length}</small>
                    </button>
                ))}
            </div>

            <div className={styles.filtrosVentas}>
                <label className={styles.buscadorVentas}>
                    <FaMagnifyingGlass aria-hidden="true" />
                    <input
                        type="search"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        placeholder={actual.buscar}
                        aria-label={actual.buscar}
                    />
                </label>
                {vista === "producto" && (
                    <div className={styles.segmentoVentas} role="radiogroup" aria-label="Agrupar productos">
                        <button type="button" role="radio" aria-checked={porPresentacion} className={porPresentacion ? styles.active : ""} onClick={() => setPorPresentacion(true)}>
                            Por presentación
                        </button>
                        <button type="button" role="radio" aria-checked={!porPresentacion} className={!porPresentacion ? styles.active : ""} onClick={() => setPorPresentacion(false)}>
                            Por producto
                        </button>
                    </div>
                )}
            </div>
            <p className={styles.notaVentas}>
                {vista === "producto" &&
                    (porPresentacion
                        ? "Cada presentación aparece por separado (p. ej. unidad y six pack); la cantidad es de esa presentación."
                        : "Presentaciones del mismo producto juntas; la cantidad se muestra por presentación.")}
                {(vista === "marca" || vista === "categoria") && "Cantidad en unidades base (un six pack cuenta 6)."}
                {vista === "adicional" && "Agrupados por descripción. \"3 × Tinto\" suma 3 tintos."}
            </p>

            {items.length === 0 ? (
                <div className={styles.emptyState}>
                    <FaRegFolderOpen />
                    <p>{termino ? "Nada coincide con la búsqueda." : "No hay ventas para este rango."}</p>
                </div>
            ) : (
                <div className={styles.gridVentas}>
                    {items.map((item, index) => {
                        if (vista === "producto") {
                            return (
                                <article key={`${item.id_producto}-${item.id_presentacion ?? "todas"}-${index}`} className={styles.ventaCard}>
                                    <div className={styles.ventaImageWrap}>
                                        <ImagenPrevia src={item.imagen} alt={item.producto} />
                                    </div>
                                    <div className={styles.ventaBody}>
                                        <strong>{item.producto}</strong>
                                        <span>
                                            {item.presentacion ? `${item.presentacion} · ` : ""}
                                            {item.marca}
                                        </span>
                                        <div className={styles.ventaMeta}>
                                            <span>{item.desglose ? item.desglose.join(" · ") : `Cant. ${item.cantidad}`}</span>
                                            <span>{formatMoney(item.total)}</span>
                                        </div>
                                    </div>
                                </article>
                            );
                        }

                        const nombre = vista === "marca" ? item.marca : vista === "categoria" ? item.categoria : item.descripcion;
                        return (
                            <article key={`${nombre}-${index}`} className={styles.ventaCard}>
                                <div className={styles.ventaBadge}>
                                    <actual.icono />
                                </div>
                                <div className={styles.ventaBody}>
                                    <strong>{nombre}</strong>
                                    {vista === "adicional" && item.registros > 1 && <span>{item.registros} registros</span>}
                                    <div className={styles.ventaMeta}>
                                        <span>Cant. {item.cantidad}</span>
                                        <span>{formatMoney(item.total)}</span>
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
