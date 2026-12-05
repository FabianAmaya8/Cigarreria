import { useMemo, useState } from "react";
import { Line } from "react-chartjs-2";
import {
    CategoryScale,
    Chart as ChartJS,
    Legend,
    LinearScale,
    LineElement,
    PointElement,
    Tooltip,
} from "chart.js";
import styles from "@/modulos/proveedores/estilos/Proveedores.module.scss";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha, marcaTiempo } from "@/compartido/utilidades/fechas";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

// Aumento que se resalta (decisión F5), igual que las alertas de compra del backend.
const UMBRAL_AUMENTO = 0.2;

/** Lee un color del tema (las variables cambian entre claro y oscuro). */
function colorTema(variable, respaldo) {
    if (typeof window === "undefined") return respaldo;
    return getComputedStyle(document.body).getPropertyValue(variable).trim() || respaldo;
}

/**
 * Evolución del precio por unidad base de un producto con este proveedor
 * (precio recibido, o el pedido si aún no se recibe, dividido por la equivalencia).
 */
export default function GraficoPrecios({ historial = [] }) {
    const productos = useMemo(() => {
        const mapa = new Map();
        historial.forEach((fila) => mapa.set(fila.id_producto, fila.producto));
        return [...mapa.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    }, [historial]);

    const [idProducto, setIdProducto] = useState(() => productos[0]?.[0] ?? null);
    const elegido = productos.some(([id]) => id === idProducto) ? idProducto : productos[0]?.[0];

    const puntos = useMemo(
        () =>
            historial
                .filter((fila) => fila.id_producto === elegido)
                .map((fila) => ({
                    fecha: fila.fecha_recepcion || fila.fecha_pedido,
                    precio: Number(fila.precio_recibido ?? fila.precio_pedido) / Math.max(1, Number(fila.factor_conversion || 1)),
                    presentacion: fila.presentacion,
                }))
                .sort((a, b) => marcaTiempo(a.fecha) - marcaTiempo(b.fecha)),
        [historial, elegido],
    );

    if (!productos.length) return null;

    const anterior = puntos.length > 1 ? puntos[puntos.length - 2].precio : null;
    const ultimo = puntos.length ? puntos[puntos.length - 1].precio : null;
    const variacion = anterior ? (ultimo - anterior) / anterior : 0;

    const rojo = colorTema("--rojo-500", "#c62828");
    const texto = colorTema("--texto-sec", "#888");
    const rejilla = colorTema("--card-border", "#ccc");

    const datos = {
        labels: puntos.map((p) => formatoFecha(p.fecha)),
        datasets: [
            {
                label: "Precio por unidad base",
                data: puntos.map((p) => p.precio),
                borderColor: rojo,
                backgroundColor: rojo,
                tension: 0.25,
            },
        ],
    };

    const opciones = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false },
            tooltip: {
                callbacks: {
                    label: (contexto) => `${formatMoney(contexto.parsed.y)} · ${puntos[contexto.dataIndex]?.presentacion}`,
                },
            },
        },
        scales: {
            x: { ticks: { color: texto }, grid: { color: rejilla } },
            y: { ticks: { color: texto, callback: (valor) => formatMoney(valor) }, grid: { color: rejilla } },
        },
    };

    return (
        <div className={styles.graficoPrecios}>
            <div className={styles.graficoEncabezado}>
                <select className={styles.fieldSelect} value={elegido ?? ""} onChange={(e) => setIdProducto(Number(e.target.value))}>
                    {productos.map(([id, nombre]) => (
                        <option key={id} value={id}>
                            {nombre}
                        </option>
                    ))}
                </select>
                {variacion > UMBRAL_AUMENTO && (
                    <span className={`${styles.badge} ${styles.badgeWarning}`}>
                        Subió {Math.round(variacion * 100)} % frente a la compra anterior
                    </span>
                )}
            </div>
            <div className={styles.graficoLienzo}>
                <Line data={datos} options={opciones} />
            </div>
        </div>
    );
}
