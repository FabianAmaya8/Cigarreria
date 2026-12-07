import { useState } from "react";
import { useEstadisticas } from "@/modulos/estadisticas/hooks/useEstadisticas";
import styles from "@/modulos/estadisticas/estilos/PaginaEstadisticas.module.scss";
import { Hourglass } from "ldrs/react";
import ui from "@/compartido/ui/controles.module.scss";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { MiniaturaProducto } from "@/compartido/ui/Avatar";
import { formatMoney } from "@/compartido/utilidades/formato";
import { useColoresTema, conAlfa } from "@/compartido/hooks/useColoresTema";
import { Bar, Doughnut } from "react-chartjs-2";
import {
    Chart as ChartJS,
    Title,
    Tooltip,
    Legend,
    BarElement,
    CategoryScale,
    LinearScale,
    ArcElement,
} from "chart.js";

ChartJS.register(Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale, ArcElement);

// Series de los gráficos: alternan rojo y azul de la marca con los estados,
// para que las categorías se distingan sin salir de la paleta.
const VARIABLES_SERIES = [
    "--rojo-500", "--azul-500", "--success", "--warning",
    "--rojo-300", "--azul-300", "--rojo-700", "--azul-700",
];
const VARIABLES_EJES = ["--texto-sec", "--card-border", "--card-bg"];
const OPCIONES_TOP = [5, 10, 15];

/** Contenido de una tarjeta según el estado de su consulta. */
function Contenido({ cargando, error, vacio, textoVacio, children }) {
    if (cargando) {
        return (
            <div className={styles.cargando}>
                <Hourglass size={56} speed={1.4} color="var(--azul-500)" />
            </div>
        );
    }
    if (error) return <p className={ui.errorGeneral}>Error: {error}</p>;
    if (vacio) return <EstadoVacio icono="bx bx-bar-chart-alt-2" titulo={textoVacio} />;
    return children;
}

/** Encabezado de tarjeta con ícono de color. */
function Cabecera({ icono, tono, titulo, detalle }) {
    return (
        <header className={styles.tarjetaCabecera}>
            <span className={`${styles.iconoTarjeta} ${styles[tono]}`}>
                <i className={icono} aria-hidden="true" />
            </span>
            <div>
                <h3>{titulo}</h3>
                {detalle && <small>{detalle}</small>}
            </div>
        </header>
    );
}

/**
 * Estadísticas de productos: indicadores, los más y menos vendidos, los que más
 * ingresos dejan y los de menor stock. Los colores salen del tema activo.
 */
const PaginaEstadisticas = ({ limit = 10 }) => {
    const [top, setTop] = useState(OPCIONES_TOP.includes(limit) ? limit : 10);
    const { masVendidos, menosVendidos, masIngresos, menosStock, loading, error } = useEstadisticas(top);

    // Colores del tema activo: el lienzo de Chart.js no entiende var(--x).
    const colores = useColoresTema([...VARIABLES_SERIES, ...VARIABLES_EJES]);
    const series = VARIABLES_SERIES.map((v) => colores[v]);
    const texto = colores["--texto-sec"];
    const rejilla = colores["--card-border"];

    // ---------- Indicadores ----------
    const unidadesTop = masVendidos.reduce((suma, p) => suma + Number(p.total_vendido || 0), 0);
    const ingresosTop = masIngresos.reduce((suma, p) => suma + Number(p.ingresos || 0), 0);
    const estrella = masVendidos[0];
    const bajoMinimo = menosStock.filter((p) => p.stock_minimo > 0 && p.stock_actual <= p.stock_minimo).length;

    // ---------- Gráficos ----------
    const opcionesBarras = (formato = (v) => v) => ({
        indexAxis: "y",
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => ` ${formato(ctx.parsed.x)}` } },
        },
        scales: {
            x: { ticks: { color: texto }, grid: { color: rejilla }, border: { display: false } },
            y: { ticks: { color: texto, autoSkip: false }, grid: { display: false }, border: { display: false } },
        },
    });

    const barras = (lista, color) => ({
        labels: lista.map((p) => p.nombre),
        datasets: [
            {
                label: "Unidades vendidas",
                data: lista.map((p) => p.total_vendido),
                backgroundColor: conAlfa(color, 0.75),
                hoverBackgroundColor: color,
                borderRadius: 6,
                borderSkipped: false,
                barThickness: 18,
            },
        ],
    });

    // Alto del gráfico de barras según la cantidad de productos.
    const altoBarras = (lista) => ({ height: `${Math.max(180, lista.length * 32 + 40)}px` });

    const dataIngresos = {
        labels: masIngresos.map((p) => p.nombre),
        datasets: [
            {
                data: masIngresos.map((p) => p.ingresos),
                backgroundColor: masIngresos.map((_, i) => conAlfa(series[i % series.length], 0.85)),
                hoverBackgroundColor: masIngresos.map((_, i) => series[i % series.length]),
                borderColor: colores["--card-bg"],
                borderWidth: 3,
                hoverOffset: 8,
            },
        ],
    };

    const opcionesDona = {
        cutout: "68%",
        plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => ` ${formatMoney(ctx.parsed)}` } },
        },
    };

    return (
        <main className={styles.estadisticas}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Estadísticas</h2>
                    <p>Rendimiento de los productos según las ventas registradas.</p>
                </div>
                <div className={styles.selectorTop} role="group" aria-label="Cantidad de productos">
                    {OPCIONES_TOP.map((opcion) => (
                        <button
                            key={opcion}
                            type="button"
                            className={top === opcion ? styles.topActivo : ""}
                            aria-pressed={top === opcion}
                            onClick={() => setTop(opcion)}
                        >
                            Top {opcion}
                        </button>
                    ))}
                </div>
            </header>

            {/* ---------- Indicadores ---------- */}
            <section className={styles.indicadores}>
                <article className={`${styles.indicador} ${styles.azul}`}>
                    <span className={styles.indicadorIcono}>
                        <i className="bx bx-cart" aria-hidden="true" />
                    </span>
                    <div>
                        <span>Unidades vendidas</span>
                        <strong>{unidadesTop.toLocaleString("es-CO")}</strong>
                        <small>en el top {top}</small>
                    </div>
                </article>
                <article className={`${styles.indicador} ${styles.verde}`}>
                    <span className={styles.indicadorIcono}>
                        <i className="bx bx-dollar-circle" aria-hidden="true" />
                    </span>
                    <div>
                        <span>Ingresos</span>
                        <strong>{formatMoney(ingresosTop)}</strong>
                        <small>de los {masIngresos.length} que más venden</small>
                    </div>
                </article>
                <article className={`${styles.indicador} ${styles.rojo}`}>
                    {estrella ? (
                        <MiniaturaProducto src={estrella.imagen} alt={estrella.nombre} tamano="lg" />
                    ) : (
                        <span className={styles.indicadorIcono}>
                            <i className="bx bx-star" aria-hidden="true" />
                        </span>
                    )}
                    <div>
                        <span>Producto estrella</span>
                        <strong className={styles.textoLargo} title={estrella?.nombre}>
                            {estrella?.nombre || "—"}
                        </strong>
                        <small>{estrella ? `${estrella.total_vendido} unidades` : "Aún no hay ventas"}</small>
                    </div>
                </article>
                <article className={`${styles.indicador} ${bajoMinimo > 0 ? styles.ambar : styles.verde}`}>
                    <span className={styles.indicadorIcono}>
                        <i className={bajoMinimo > 0 ? "bx bx-error" : "bx bx-check-shield"} aria-hidden="true" />
                    </span>
                    <div>
                        <span>Bajo el mínimo</span>
                        <strong>{bajoMinimo}</strong>
                        <small>{bajoMinimo > 0 ? "productos por reponer" : "stock en orden"}</small>
                    </div>
                </article>
            </section>

            {/* ---------- Gráficos ---------- */}
            <section className={styles.rejilla}>
                <article className={styles.tarjeta}>
                    <Cabecera icono="bx bx-trending-up" tono="azul" titulo="Más vendidos" detalle="Unidades vendidas" />
                    <Contenido
                        cargando={loading.masVendidos}
                        error={error.masVendidos}
                        vacio={!masVendidos.length}
                        textoVacio="Aún no hay ventas"
                    >
                        <div className={styles.grafico} style={altoBarras(masVendidos)}>
                            <Bar data={barras(masVendidos, colores["--azul-500"])} options={opcionesBarras()} />
                        </div>
                    </Contenido>
                </article>

                <article className={styles.tarjeta}>
                    <Cabecera icono="bx bx-trending-down" tono="rojo" titulo="Menos vendidos" detalle="Productos con menos salida" />
                    <Contenido
                        cargando={loading.menosVendidos}
                        error={error.menosVendidos}
                        vacio={!menosVendidos.length}
                        textoVacio="Sin datos"
                    >
                        {/* Lista y no gráfico: muchos productos tienen 0 ventas y las barras quedarían vacías. */}
                        <ul className={styles.menosVendidos}>
                            {menosVendidos.map((p, i) => (
                                <li key={`${p.id_producto}-${p.id_presentacion ?? i}`}>
                                    <MiniaturaProducto src={p.imagen} alt={p.nombre} tamano="sm" />
                                    <div className={styles.stockTexto}>
                                        <strong title={p.nombre}>{p.nombre}</strong>
                                        {p.nombre_presentacion && p.nombre_presentacion !== p.nombre && (
                                            <small>{p.nombre_presentacion}</small>
                                        )}
                                    </div>
                                    <Etiqueta tipo={Number(p.total_vendido) > 0 ? "aviso" : "peligro"}>
                                        {Number(p.total_vendido) > 0 ? `${p.total_vendido} u.` : "Sin ventas"}
                                    </Etiqueta>
                                </li>
                            ))}
                        </ul>
                    </Contenido>
                </article>

                <article className={`${styles.tarjeta} ${styles.ancha}`}>
                    <Cabecera icono="bx bx-pie-chart-alt-2" tono="verde" titulo="Ingresos por producto" detalle="Los que más dinero dejan" />
                    <Contenido
                        cargando={loading.masIngresos}
                        error={error.masIngresos}
                        vacio={!masIngresos.length}
                        textoVacio="Aún no hay ingresos"
                    >
                        <div className={styles.ingresos}>
                            <div className={styles.dona}>
                                <Doughnut data={dataIngresos} options={opcionesDona} />
                                <div className={styles.donaCentro}>
                                    <small>Total</small>
                                    <strong>{formatMoney(ingresosTop)}</strong>
                                </div>
                            </div>
                            <ol className={styles.ranking}>
                                {masIngresos.map((p, i) => {
                                    const porcentaje = ingresosTop > 0 ? (Number(p.ingresos) / ingresosTop) * 100 : 0;
                                    const color = series[i % series.length];
                                    return (
                                        <li key={`${p.id_producto}-${p.id_presentacion ?? i}`}>
                                            <span className={styles.posicion} style={{ "--color": color }}>
                                                {i + 1}
                                            </span>
                                            <MiniaturaProducto src={p.imagen} alt={p.nombre} tamano="sm" />
                                            <div className={styles.rankingTexto}>
                                                <div>
                                                    <strong title={p.nombre}>{p.nombre}</strong>
                                                    <b>{formatMoney(p.ingresos)}</b>
                                                </div>
                                                <span className={styles.barraPorcentaje}>
                                                    <span style={{ width: `${porcentaje}%`, background: color }} />
                                                </span>
                                                <small>
                                                    {p.total_vendido} unidades · {porcentaje.toFixed(1)} %
                                                </small>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>
                        </div>
                    </Contenido>
                </article>

                <article className={`${styles.tarjeta} ${styles.ancha}`}>
                    <Cabecera icono="bx bx-package" tono="ambar" titulo="Productos con menos stock" detalle="Unidades base (sueltas + selladas)" />
                    <Contenido
                        cargando={loading.menosStock}
                        error={error.menosStock}
                        vacio={!menosStock.length}
                        textoVacio="Sin productos"
                    >
                        <ul className={styles.stock}>
                            {menosStock.map((p) => {
                                const bajo = p.stock_minimo > 0 && p.stock_actual <= p.stock_minimo;
                                const agotado = p.stock_actual <= 0;
                                // Barra respecto al doble del mínimo: a la mitad = en el mínimo.
                                const referencia = Math.max(p.stock_minimo * 2, p.stock_actual, 1);
                                const ancho = Math.min(100, (p.stock_actual / referencia) * 100);
                                return (
                                    <li key={p.id_producto} className={agotado ? styles.agotado : bajo ? styles.bajo : styles.normal}>
                                        <MiniaturaProducto src={p.imagen} alt={p.nombre} tamano="sm" />
                                        <div className={styles.stockTexto}>
                                            <strong title={p.nombre}>{p.nombre}</strong>
                                            <span className={styles.barraStock}>
                                                <span style={{ width: `${ancho}%` }} />
                                                {p.stock_minimo > 0 && <i className={styles.marcaMinimo} style={{ left: `${(p.stock_minimo / referencia) * 100}%` }} />}
                                            </span>
                                            <small>Mínimo: {p.stock_minimo}</small>
                                        </div>
                                        <Etiqueta tipo={agotado || bajo ? "peligro" : "exito"}>
                                            {agotado ? "Agotado" : `${p.stock_actual} u.`}
                                        </Etiqueta>
                                    </li>
                                );
                            })}
                        </ul>
                    </Contenido>
                </article>
            </section>
        </main>
    );
};

export default PaginaEstadisticas;
