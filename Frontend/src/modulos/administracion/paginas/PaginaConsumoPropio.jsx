import { useState } from "react";
import ui from "@/compartido/ui/controles.module.scss";
import tabla from "@/compartido/ui/Tabla.module.scss";
import styles from "@/modulos/administracion/estilos/Administracion.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { EstadoVacio } from "@/compartido/ui/Etiqueta";
import Paginador from "@/compartido/ui/Paginador";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import FormularioConsumoPropio from "@/modulos/administracion/componentes/FormularioConsumoPropio";
import { useResumenConsumoPropio } from "@/modulos/administracion/hooks/useConsumoPropio";
import useMovimientos from "@/modulos/inventario/hooks/useMovimientos";
import { detalleCantidad, textoAlmacenes } from "@/modulos/inventario/utilidades/movimientos";
import { formatoFechaHora, hoyNegocioISO } from "@/compartido/utilidades/fechas";

const POR_PAGINA = 25;

/** Quita el prefijo que el backend antepone al motivo ("Consumo propio: ..."). */
const motivoLimpio = (motivo) => (motivo || "—").replace(/^Consumo propio:\s*/i, "");

/** "2 Six pack (= 12 Lata)" o "3 Lata" para una fila del resumen. */
function cantidadResumen(fila) {
    const unidad = fila.unidad_medida || "unidades";
    if (!fila.presentacion || !fila.cantidad_presentacion || fila.cantidad_presentacion === fila.unidades) {
        return `${fila.unidades} ${fila.presentacion || unidad}`;
    }
    return `${fila.cantidad_presentacion} ${fila.presentacion} (= ${fila.unidades} ${unidad})`;
}

/** Miniatura de la presentación (clic para ampliar) o un ícono si no tiene imagen. */
function Miniatura({ src, alt }) {
    return (
        <span className={styles.miniatura}>
            <ImagenPrevia src={src} alt={alt} fallback={<i className="bx bx-package" aria-hidden="true" />} />
        </span>
    );
}

/**
 * Consumo propio (solo administrador): registro rápido, resumen por producto del
 * rango elegido (por defecto, el mes en curso) e historial de cada consumo.
 */
export default function PaginaConsumoPropio() {
    const hoy = hoyNegocioISO();
    const [desde, setDesde] = useState(`${hoy.slice(0, 8)}01`);
    const [hasta, setHasta] = useState(hoy);
    const [pagina, setPagina] = useState(1);

    const rango = { desde, hasta };
    const resumen = useResumenConsumoPropio(rango);
    const historial = useMovimientos({ ...rango, tipo: "consumo_propio", pagina, limite: POR_PAGINA });

    const conFiltro = (asignar) => (evento) => {
        asignar(evento.target.value);
        setPagina(1);
    };

    // Una fila por producto y presentación.
    const productos = resumen.data?.productos || [];
    const productosDistintos = new Set(productos.map((p) => p.id_producto)).size;
    const items = historial.data?.items || [];
    const total = historial.data?.total || 0;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Consumo propio</h2>
                    <p>Lo que sale del inventario sin venta ni movimiento de caja. Solo lo ve el administrador.</p>
                </div>
                <div className={ui.grupoBotones}>
                    <input type="date" value={desde} max={hasta || undefined} onChange={conFiltro(setDesde)} aria-label="Desde" title="Desde" />
                    <input type="date" value={hasta} min={desde || undefined} onChange={conFiltro(setHasta)} aria-label="Hasta" title="Hasta" />
                </div>
            </header>

            <FormularioConsumoPropio />

            <section className={`${ui.tarjeta} ${styles.panel}`}>
                <h3>Resumen por presentación</h3>
                {resumen.isLoading && <Cargando />}
                {resumen.error && <MensajeError msg={resumen.error.message} />}
                {resumen.data && (
                    <div className={styles.totales}>
                        <div>
                            <span>Registros</span>
                            <strong>{resumen.data.registros}</strong>
                        </div>
                        <div>
                            <span>Unidades consumidas</span>
                            <strong>{resumen.data.unidades}</strong>
                        </div>
                        <div>
                            <span>Productos distintos</span>
                            <strong>{productosDistintos}</strong>
                        </div>
                    </div>
                )}
                {resumen.data && productos.length === 0 && (
                    <EstadoVacio icono="bx bx-coffee" titulo="Sin consumo propio" texto="No hay consumos en este rango de fechas." />
                )}
                {productos.length > 0 && (
                    <div className={tabla.tablaContenedor}>
                        <table className={tabla.tabla}>
                            <thead>
                                <tr>
                                    <th aria-label="Imagen" />
                                    <th>Producto</th>
                                    <th>Cantidad</th>
                                    <th>Registros</th>
                                </tr>
                            </thead>
                            <tbody>
                                {productos.map((p) => (
                                    <tr key={`${p.id_producto}-${p.id_presentacion}`}>
                                        <td data-etiqueta="Imagen">
                                            <Miniatura src={p.imagen} alt={`${p.producto} · ${p.presentacion}`} />
                                        </td>
                                        <td data-etiqueta="Producto">
                                            <span>
                                                {p.producto || "—"}
                                                <small>{p.presentacion}</small>
                                            </span>
                                        </td>
                                        <td data-etiqueta="Cantidad">{cantidadResumen(p)}</td>
                                        <td data-etiqueta="Registros">{p.registros}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <section className={`${ui.tarjeta} ${styles.panel}`}>
                <h3>Historial</h3>
                {historial.isLoading && <Cargando />}
                {historial.error && <MensajeError msg={historial.error.message} />}
                {!historial.isLoading && !historial.error && total === 0 && (
                    <EstadoVacio icono="bx bx-history" titulo="Sin registros" texto="No hay consumos en este rango de fechas." />
                )}
                {items.length > 0 && (
                    <div className={tabla.tablaContenedor}>
                        <table className={tabla.tabla}>
                            <thead>
                                <tr>
                                    <th aria-label="Imagen" />
                                    <th>Fecha</th>
                                    <th>Producto</th>
                                    <th>Cantidad</th>
                                    <th>Almacén</th>
                                    <th>Motivo</th>
                                    <th>Usuario</th>
                                </tr>
                            </thead>
                            <tbody>
                                {items.map((m) => (
                                    <tr key={m.id_movimiento}>
                                        <td data-etiqueta="Imagen">
                                            <Miniatura src={m.imagen} alt={`${m.producto} · ${m.presentacion}`} />
                                        </td>
                                        <td data-etiqueta="Fecha">{formatoFechaHora(m.fecha)}</td>
                                        <td data-etiqueta="Producto">
                                            <span>
                                                {m.producto || "—"}
                                                <small>{m.presentacion}</small>
                                            </span>
                                        </td>
                                        <td data-etiqueta="Cantidad">{detalleCantidad(m)}</td>
                                        <td data-etiqueta="Almacén">{textoAlmacenes(m)}</td>
                                        <td data-etiqueta="Motivo">{motivoLimpio(m.motivo)}</td>
                                        <td data-etiqueta="Usuario">{m.usuario || "—"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                <Paginador pagina={pagina} paginas={Math.max(1, Math.ceil(total / POR_PAGINA))} total={total} porPagina={POR_PAGINA} irA={setPagina} />
            </section>
        </main>
    );
}
