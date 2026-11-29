import { useDeferredValue, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import styles from "@/modulos/inventario/estilos/Gestion.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import tabla from "@/compartido/ui/Tabla.module.scss";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import BarraFiltros from "@/compartido/ui/BarraFiltros";
import Paginador from "@/compartido/ui/Paginador";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import useMovimientos from "@/modulos/inventario/hooks/useMovimientos";
import useProductos from "@/modulos/inventario/hooks/useProductos";
import useAlmacenes from "@/modulos/inventario/hooks/useAlmacenes";
import { useUsuarios } from "@/modulos/usuarios/hooks/useUsuarios";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import { presentacionesOrdenadas } from "@/compartido/utilidades/presentaciones";

const TIPOS = {
    entrada: { texto: "Entrada", tipo: "exito" },
    salida: { texto: "Salida", tipo: "peligro" },
    ajuste: { texto: "Ajuste", tipo: "aviso" },
    transferencia: { texto: "Transferencia", tipo: "info" },
    apertura: { texto: "Apertura", tipo: "neutro" },
    consumo_propio: { texto: "Consumo propio", tipo: "aviso" },
};

function detalleCantidad(movimiento) {
    if (movimiento.tipo === "apertura") {
        return `${movimiento.cantidad_presentacion ?? 1} ${movimiento.presentacion ?? ""} → ${movimiento.cantidad_destino ?? movimiento.cantidad} ${movimiento.presentacion_destino ?? "sueltas"}`;
    }
    if (movimiento.cantidad_presentacion && movimiento.factor_conversion > 1) {
        return `${movimiento.cantidad_presentacion} × ${movimiento.presentacion} (= ${movimiento.cantidad} unidades)`;
    }
    return `${movimiento.cantidad} ${movimiento.presentacion ?? "unidades"}`;
}

function textoAlmacenes(movimiento) {
    if (movimiento.almacen_origen && movimiento.almacen_destino) {
        return `${movimiento.almacen_origen} → ${movimiento.almacen_destino}`;
    }
    return movimiento.almacen_destino || movimiento.almacen_origen || "—";
}

/**
 * Registro de movimientos de inventario (decisión A12): solo consulta, con filtros
 * por fecha, producto, presentación, tipo, almacén y usuario. Acepta `?producto=ID`.
 */
export default function PaginaMovimientos() {
    const [params] = useSearchParams();
    const { productos } = useProductos();
    const { data: almacenes = [] } = useAlmacenes();
    const { data: usuarios = [] } = useUsuarios();

    const [busqueda, setBusqueda] = useState("");
    const [desde, setDesde] = useState("");
    const [hasta, setHasta] = useState("");
    const [producto, setProducto] = useState(params.get("producto") || "");
    const [presentacion, setPresentacion] = useState("");
    const [tipo, setTipo] = useState("");
    const [almacen, setAlmacen] = useState("");
    const [usuario, setUsuario] = useState("");
    const [pagina, setPagina] = useState(1);
    const [limite, setLimite] = useState(50);

    // Evita una consulta por cada tecla mientras se escribe.
    const busquedaDiferida = useDeferredValue(busqueda.trim());

    const filtros = useMemo(
        () => ({
            desde,
            hasta,
            id_producto: producto,
            id_presentacion: presentacion,
            tipo,
            id_almacen: almacen,
            id_usuario: usuario,
            buscar: busquedaDiferida,
            pagina,
            limite,
        }),
        [desde, hasta, producto, presentacion, tipo, almacen, usuario, busquedaDiferida, pagina, limite],
    );
    const { data, isLoading, isFetching, error } = useMovimientos(filtros);

    const productoElegido = productos.find((p) => String(p.id_producto) === producto);
    const personal = usuarios.filter((u) => u.rol === 1 || u.rol === 2);
    const productosOrdenados = useMemo(() => [...productos].sort((a, b) => a.nombre.localeCompare(b.nombre)), [productos]);

    // Cualquier cambio de filtro vuelve a la primera página.
    const conFiltro = (asignar) => (evento) => {
        asignar(evento.target.value);
        setPagina(1);
    };

    const filtrosActivos = [desde, hasta, producto, presentacion, tipo, almacen, usuario].filter(Boolean).length;
    const limpiar = () => {
        setDesde("");
        setHasta("");
        setProducto("");
        setPresentacion("");
        setTipo("");
        setAlmacen("");
        setUsuario("");
        setPagina(1);
    };

    const items = data?.items || [];
    const total = data?.total || 0;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Registro de movimientos</h2>
                    <p>
                        {total} movimiento(s){isFetching && !isLoading ? " · actualizando..." : ""}
                    </p>
                </div>
            </header>

            <BarraFiltros
                busqueda={busqueda}
                alBuscar={(valor) => {
                    setBusqueda(valor);
                    setPagina(1);
                }}
                placeholder="Buscar producto o presentación..."
                activos={filtrosActivos}
                alLimpiar={limpiar}
            >
                <input type="date" value={desde} onChange={conFiltro(setDesde)} aria-label="Desde" title="Desde" />
                <input type="date" value={hasta} onChange={conFiltro(setHasta)} aria-label="Hasta" title="Hasta" />
                <select
                    value={producto}
                    onChange={(e) => {
                        setProducto(e.target.value);
                        setPresentacion("");
                        setPagina(1);
                    }}
                    aria-label="Producto"
                >
                    <option value="">Todos los productos</option>
                    {productosOrdenados.map((p) => (
                        <option key={p.id_producto} value={p.id_producto}>
                            {p.nombre}
                        </option>
                    ))}
                </select>
                {productoElegido && (
                    <select value={presentacion} onChange={conFiltro(setPresentacion)} aria-label="Presentación">
                        <option value="">Todas las presentaciones</option>
                        {presentacionesOrdenadas(productoElegido).map((p) => (
                            <option key={p.id_presentacion} value={p.id_presentacion}>
                                {p.nombre}
                            </option>
                        ))}
                    </select>
                )}
                <select value={tipo} onChange={conFiltro(setTipo)} aria-label="Tipo">
                    <option value="">Todos los tipos</option>
                    {Object.entries(TIPOS).map(([valor, { texto }]) => (
                        <option key={valor} value={valor}>
                            {texto}
                        </option>
                    ))}
                </select>
                <select value={almacen} onChange={conFiltro(setAlmacen)} aria-label="Almacén">
                    <option value="">Todos los almacenes</option>
                    {almacenes.map((a) => (
                        <option key={a.id_almacen} value={a.id_almacen}>
                            {a.nombre}
                        </option>
                    ))}
                </select>
                {personal.length > 0 && (
                    <select value={usuario} onChange={conFiltro(setUsuario)} aria-label="Usuario">
                        <option value="">Todos los usuarios</option>
                        {personal.map((u) => (
                            <option key={u.id_usuario} value={u.id_usuario}>
                                {u.nombre}
                            </option>
                        ))}
                    </select>
                )}
            </BarraFiltros>

            {error && <MensajeError msg={error.message} />}

            {!error && !isLoading && items.length === 0 && (
                <EstadoVacio icono="bx bx-transfer" titulo="Sin movimientos" texto="No hay movimientos con estos filtros." />
            )}

            {items.length > 0 && (
                <div className={tabla.tablaContenedor}>
                    <table className={tabla.tabla}>
                        <thead>
                            <tr>
                                <th>Fecha</th>
                                <th>Tipo</th>
                                <th>Producto</th>
                                <th>Cantidad</th>
                                <th>Almacén</th>
                                <th>Motivo</th>
                                <th>Usuario</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((m) => {
                                const etiqueta = TIPOS[m.tipo] || { texto: m.tipo || "—", tipo: "neutro" };
                                return (
                                    <tr key={m.id_movimiento}>
                                        <td data-etiqueta="Fecha">{formatoFechaHora(m.fecha)}</td>
                                        <td data-etiqueta="Tipo">
                                            <Etiqueta tipo={etiqueta.tipo}>{etiqueta.texto}</Etiqueta>
                                        </td>
                                        <td data-etiqueta="Producto">
                                            <span>
                                                {m.producto || "—"}
                                                <small>{m.presentacion}</small>
                                            </span>
                                        </td>
                                        <td data-etiqueta="Cantidad">{detalleCantidad(m)}</td>
                                        <td data-etiqueta="Almacén">{textoAlmacenes(m)}</td>
                                        <td data-etiqueta="Motivo">{m.motivo || "—"}</td>
                                        <td data-etiqueta="Usuario">{m.usuario || "—"}</td>
                                    </tr>
                                );
                            })}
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
        </main>
    );
}
