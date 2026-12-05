import { useEstadisticas } from "@/modulos/estadisticas/hooks/useEstadisticas";
import stylesEstadisticas from "@/modulos/estadisticas/estilos/PaginaEstadisticas.module.scss";
import { Hourglass } from "ldrs/react";
import ui from "@/compartido/ui/controles.module.scss";
import tabla from "@/compartido/ui/Tabla.module.scss";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { Bar, PolarArea } from "react-chartjs-2";
import {
    Chart as ChartJS,
    Title,
    Tooltip,
    Legend,
    BarElement,
    CategoryScale,
    LinearScale,
    ArcElement,
    RadialLinearScale
} from "chart.js";

ChartJS.register(
    Title,
    Tooltip,
    Legend,
    BarElement,
    CategoryScale,
    LinearScale,
    ArcElement,
    RadialLinearScale
);

const PaginaEstadisticas = ({ limit = 15 }) => {
    const { masVendidos, menosVendidos, masIngresos, menosStock, loading, error } = useEstadisticas(limit);

    // Gráfico: Productos más vendidos
    const dataMasVendidos = {
        labels: masVendidos.map((p) => p.nombre),
        datasets: [
            {
                label: "Cantidad vendida",
                data: masVendidos.map((p) => p.total_vendido),
                backgroundColor: "#36A2EB",
            },
        ],
    };

    // Gráfico: Productos menos vendidos
    const dataMenosVendidos = {
        labels: menosVendidos.map((p) => p.nombre),
        datasets: [
            {
                label: "Cantidad vendida",
                data: menosVendidos.map((p) => p.total_vendido),
                backgroundColor: "#36A2EB",
            },
        ],
    };

    // Gráfico: Productos con más ingresos
    const dataMasIngresos = {
        labels: masIngresos.map((p) => p.nombre),
        datasets: [
            {
                label: "Ingresos ($)",
                data: masIngresos.map((p) => p.ingresos),
                backgroundColor: [
                    "#FFCE5655", "#4BC0C055", "#9966FF55",
                    "#FF9F4055", "#C9CBCF55", "#36A2EB55",
                    "#FF638455", "#FF7F5055", "#FFCE5655",
                    "#4BC0C055", "#9966FF55", "#FF9F4055",
                    "#C9CBCF55", "#36A2EB55", "#FF638455",
                ],
            },
        ],
    };

    return (
        <main className={`${stylesEstadisticas.estadisticas}`}>
            <h2>📊 Estadísticas</h2>

            {/* Gráfico más vendidos */}
            <div className={stylesEstadisticas.chartContainer}>
                <h3>Productos más vendidos</h3>
                {loading.masVendidos ? (
                    <Hourglass size={80} speed={1} color="var(--azul-500)" />
                ) : error.masVendidos ? (
                    <p className={ui.errorGeneral}>Error: {error.masVendidos}</p>
                ) : !masVendidos?.length ? (
                    <EstadoVacio icono="bx bx-bar-chart-alt-2" titulo="Aún no hay ventas" />
                ) : (
                    <Bar data={dataMasVendidos} />
                )}
            </div>

            {/* Gráfico menos vendidos */}
            <div className={stylesEstadisticas.chartContainer}>
                <h3>Productos menos vendidos</h3>
                {loading.menosVendidos ? (
                    <Hourglass size={80} speed={1} color="var(--azul-500)" />
                ) : error.menosVendidos ? (
                    <p className={ui.errorGeneral}>Error: {error.menosVendidos}</p>
                ) : !menosVendidos?.length ? (
                    <EstadoVacio icono="bx bx-bar-chart-alt-2" titulo="Sin datos" />
                ) : (
                    <Bar data={dataMenosVendidos} />
                )}
            </div>

            {/* Gráfico más ingresos */}
            <div className={stylesEstadisticas.chartContainer}>
                <h3>Productos con más ingresos</h3>
                {loading.masIngresos ? (
                    <Hourglass size={80} speed={1} color="var(--azul-500)" />
                ) : error.masIngresos ? (
                    <p className={ui.errorGeneral}>Error: {error.masIngresos}</p>
                ) : !masIngresos?.length ? (
                    <EstadoVacio icono="bx bx-bar-chart-alt-2" titulo="Aún no hay ingresos" />
                ) : (
                    <PolarArea data={dataMasIngresos} />
                )}
            </div>

            {/* Tabla de productos con menos stock */}
            <div className={stylesEstadisticas.tableContainer}>
                <h3>📉 Productos con menos stock</h3>
                {loading.menosStock ? (
                    <Hourglass size={80} speed={1} color="var(--azul-500)" />
                ) : error.menosStock ? (
                    <p className={ui.errorGeneral}>Error: {error.menosStock}</p>
                ) : (
                    <div className={tabla.tablaContenedor}>
                        <table className={tabla.tabla}>
                            <thead>
                                <tr>
                                    <th scope="col">#</th>
                                    <th scope="col">Producto</th>
                                    <th scope="col">Stock actual</th>
                                    <th scope="col">Stock mínimo</th>
                                </tr>
                            </thead>
                            <tbody>
                                {menosStock.map((p, index) => (
                                    <tr key={p.id_producto}>
                                        <td data-etiqueta="#">{index + 1}</td>
                                        <td data-etiqueta="Producto">{p.nombre}</td>
                                        <td data-etiqueta="Stock actual">
                                            {/* Stock total en unidades base (sueltas + selladas). */}
                                            <Etiqueta tipo={p.stock_minimo > 0 && p.stock_actual <= p.stock_minimo ? "peligro" : "exito"}>
                                                {p.stock_actual}
                                            </Etiqueta>
                                        </td>
                                        <td data-etiqueta="Stock mínimo">
                                            <Etiqueta tipo="neutro">{p.stock_minimo}</Etiqueta>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </main>
    );
};

export default PaginaEstadisticas;