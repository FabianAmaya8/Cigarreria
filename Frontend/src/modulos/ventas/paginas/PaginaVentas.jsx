import { useDeferredValue, useMemo, useState } from "react";
import styles from "@/modulos/ventas/estilos/Ventas.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import tabla from "@/compartido/ui/Tabla.module.scss";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import BarraFiltros from "@/compartido/ui/BarraFiltros";
import Paginador from "@/compartido/ui/Paginador";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import ModalDetalleVenta from "@/modulos/ventas/componentes/ModalDetalleVenta";
import { useVentas } from "@/modulos/ventas/hooks/useVentas";
import { useUsuarios } from "@/modulos/usuarios/hooks/useUsuarios";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora, hoyNegocioISO } from "@/compartido/utilidades/fechas";

const CONCEPTOS = { recarga: "Recarga", chance: "Chance", adicional: "Adicional" };
const ESTADOS = { pagada: "Pagada", pendiente: "Pendiente", fiada: "Fiada", cancelada: "Cancelada" };

/**
 * Historial de ventas (decisión C4): consulta con filtros por fecha, vendedor,
 * estado y búsqueda (número de venta o producto). Por defecto muestra las de hoy.
 */
export default function PaginaVentas() {
    const hoy = hoyNegocioISO();
    const { data: usuarios = [] } = useUsuarios();

    const [busqueda, setBusqueda] = useState("");
    const [desde, setDesde] = useState(hoy);
    const [hasta, setHasta] = useState(hoy);
    const [vendedor, setVendedor] = useState("");
    const [estado, setEstado] = useState("");
    const [pagina, setPagina] = useState(1);
    const [limite, setLimite] = useState(25);
    const [ventaAbierta, setVentaAbierta] = useState(null);

    const busquedaDiferida = useDeferredValue(busqueda.trim());
    const filtros = useMemo(
        () => ({ desde, hasta, id_usuario: vendedor, estado, buscar: busquedaDiferida, pagina, limite }),
        [desde, hasta, vendedor, estado, busquedaDiferida, pagina, limite],
    );
    const { data, isLoading, isFetching, error } = useVentas(filtros);

    // El vendedor solo recibe clientes en /api/usuarios: el filtro por vendedor queda para el administrador.
    const personal = usuarios.filter((u) => u.rol === 1 || u.rol === 2);

    const conFiltro = (asignar) => (evento) => {
        asignar(evento.target.value);
        setPagina(1);
    };

    const filtrosActivos = [desde !== hoy, hasta !== hoy, vendedor, estado].filter(Boolean).length;
    const limpiar = () => {
        setDesde(hoy);
        setHasta(hoy);
        setVendedor("");
        setEstado("");
        setPagina(1);
    };

    const items = data?.items || [];
    const total = data?.total || 0;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Historial de ventas</h2>
                    <p>{isFetching && !isLoading ? "Actualizando..." : "Toca una venta para ver su detalle."}</p>
                </div>
            </header>

            <BarraFiltros
                busqueda={busqueda}
                alBuscar={(valor) => {
                    setBusqueda(valor);
                    setPagina(1);
                }}
                placeholder="Número de venta o producto..."
                activos={filtrosActivos}
                alLimpiar={limpiar}
            >
                <input type="date" value={desde} onChange={conFiltro(setDesde)} aria-label="Desde" title="Desde" />
                <input type="date" value={hasta} onChange={conFiltro(setHasta)} aria-label="Hasta" title="Hasta" />
                {personal.length > 0 && (
                    <select value={vendedor} onChange={conFiltro(setVendedor)} aria-label="Vendedor">
                        <option value="">Todos los vendedores</option>
                        {personal.map((u) => (
                            <option key={u.id_usuario} value={u.id_usuario}>
                                {u.nombre}
                            </option>
                        ))}
                    </select>
                )}
                <select value={estado} onChange={conFiltro(setEstado)} aria-label="Estado">
                    <option value="">Todos los estados</option>
                    {Object.entries(ESTADOS).map(([valor, texto]) => (
                        <option key={valor} value={valor}>
                            {texto}
                        </option>
                    ))}
                </select>
            </BarraFiltros>

            <section className={styles.resumen}>
                <div>
                    <span>Ventas</span>
                    <strong>{total}</strong>
                </div>
                <div>
                    <span>Total vendido</span>
                    <strong>{formatMoney(data?.suma_total || 0)}</strong>
                </div>
            </section>

            {error && <MensajeError msg={error.message} />}

            {!error && !isLoading && items.length === 0 && (
                <EstadoVacio icono="bx bx-receipt" titulo="Sin ventas" texto="No hay ventas con estos filtros." />
            )}

            {items.length > 0 && (
                <div className={tabla.tablaContenedor}>
                    <table className={tabla.tabla}>
                        <thead>
                            <tr>
                                <th>N.º</th>
                                <th>Fecha</th>
                                <th>Vendedor</th>
                                <th>Detalle</th>
                                <th>Pagos</th>
                                <th>Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((venta) => (
                                <tr
                                    key={venta.id_venta}
                                    className={styles.fila}
                                    onClick={() => setVentaAbierta(venta.id_venta)}
                                    tabIndex={0}
                                    onKeyDown={(e) => e.key === "Enter" && setVentaAbierta(venta.id_venta)}
                                >
                                    <td data-etiqueta="N.º">#{venta.id_venta}</td>
                                    <td data-etiqueta="Fecha">{formatoFechaHora(venta.fecha)}</td>
                                    <td data-etiqueta="Vendedor">{venta.usuario || "—"}</td>
                                    <td data-etiqueta="Detalle">
                                        <span className={styles.conceptos}>
                                            {venta.unidades > 0 && <Etiqueta tipo="info">{venta.unidades} producto(s)</Etiqueta>}
                                            {venta.conceptos.map((c) => (
                                                <Etiqueta key={c}>{CONCEPTOS[c] || c}</Etiqueta>
                                            ))}
                                            {venta.estado !== "pagada" && <Etiqueta tipo="aviso">{ESTADOS[venta.estado] || venta.estado}</Etiqueta>}
                                        </span>
                                    </td>
                                    <td data-etiqueta="Pagos">
                                        <span>
                                            {venta.pagos.map((p) => `${p.metodo} ${formatMoney(p.monto)}`).join(" · ") || "—"}
                                            {venta.vueltas > 0 && <small>Vueltas: {formatMoney(venta.vueltas)}</small>}
                                        </span>
                                    </td>
                                    <td data-etiqueta="Total">
                                        <strong>{formatMoney(venta.total)}</strong>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <Paginador
                pagina={pagina}
                paginas={Math.max(1, Math.ceil(total / limite))}
                total={total}
                porPagina={limite}
                irA={setPagina}
                cambiarPorPagina={(cantidad) => {
                    setLimite(cantidad);
                    setPagina(1);
                }}
                opciones={[25, 50, 100]}
            />

            {ventaAbierta && <ModalDetalleVenta idVenta={ventaAbierta} alCerrar={() => setVentaAbierta(null)} />}
        </main>
    );
}
