import { useDeferredValue, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import styles from "@/modulos/inventario/estilos/Gestion.module.scss";
import mov from "@/modulos/inventario/estilos/Movimientos.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import tabla from "@/compartido/ui/Tabla.module.scss";
import registro from "@/compartido/ui/Registro.module.scss";
import { MiniaturaProducto, PersonaEnLinea } from "@/compartido/ui/Avatar";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import BarraFiltros from "@/compartido/ui/BarraFiltros";
import Paginador from "@/compartido/ui/Paginador";
import { EstadoVacio } from "@/compartido/ui/Etiqueta";
import useMovimientos from "@/modulos/inventario/hooks/useMovimientos";
import useProductos from "@/modulos/inventario/hooks/useProductos";
import useAlmacenes from "@/modulos/inventario/hooks/useAlmacenes";
import { useUsuarios } from "@/modulos/usuarios/hooks/useUsuarios";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { formatoFecha, formatoHora } from "@/compartido/utilidades/fechas";
import { presentacionesOrdenadas } from "@/compartido/utilidades/presentaciones";
import {
    TIPOS_MOVIMIENTO_INVENTARIO as TIPOS,
    cantidadCorta,
    detalleCantidad,
    textoAlmacenes,
    tiposMovimientoVisibles,
} from "@/modulos/inventario/utilidades/movimientos";

/**
 * Registro de movimientos de inventario (decisión A12): solo consulta, con filtros
 * por fecha, producto, presentación, tipo, almacén y usuario. Acepta `?producto=ID`.
 * El vendedor no ve el consumo propio: el backend lo excluye y aquí no se ofrece el filtro.
 */
export default function PaginaMovimientos() {
    const [params] = useSearchParams();
    const { user } = useSesion();
    const esAdmin = user?.rol === 1;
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
                    {tiposMovimientoVisibles(esAdmin).map(([valor, { texto }]) => (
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
                <div className={`${tabla.tablaContenedor} ${mov.contenedor}`}>
                    <table className={`${tabla.tabla} ${registro.tablaRegistro} ${mov.tablaMovimientos}`}>
                        <thead>
                            <tr>
                                <th>Producto</th>
                                <th>Tipo</th>
                                <th>Cantidad</th>
                                <th>Almacén</th>
                                <th>Motivo</th>
                                <th>Usuario</th>
                                <th>Fecha</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((m) => {
                                const tipoMov = TIPOS[m.tipo] || { texto: m.tipo || "—", tipo: "neutro", icono: "bx bx-circle" };
                                const signo = m.tipo === "entrada" ? "+ " : m.tipo === "salida" || m.tipo === "consumo_propio" ? "− " : "";
                                return (
                                    <tr key={m.id_movimiento}>
                                        <td data-etiqueta="Producto" className={mov.colProducto}>
                                            <div className={registro.celdaProducto}>
                                                <MiniaturaProducto src={m.imagen} alt={m.presentacion || m.producto} />
                                                <div className={registro.textoProducto}>
                                                    <strong>{m.producto || "—"}</strong>
                                                    {m.presentacion && <small>{m.presentacion}</small>}
                                                </div>
                                            </div>
                                        </td>
                                        <td data-etiqueta="Tipo" className={mov.colTipo}>
                                            <span className={registro.celdaTipo}>
                                                <span className={`${registro.iconoTipo} ${registro[tipoMov.tipo] || ""}`}>
                                                    <i className={tipoMov.icono} aria-hidden="true" />
                                                </span>
                                                {tipoMov.texto}
                                            </span>
                                        </td>
                                        <td data-etiqueta="Cantidad" className={mov.colCantidad}>
                                            <span
                                                className={`${registro.pastilla} ${mov.cantidad} ${registro[tipoMov.tipo] || ""}`}
                                                title={detalleCantidad(m)}
                                            >
                                                {signo}
                                                {cantidadCorta(m)}
                                            </span>
                                        </td>
                                        <td data-etiqueta="Almacén" className={mov.colAlmacen}>
                                            <span className={registro.conIcono}>
                                                <i className={m.almacen_origen && m.almacen_destino ? "bx bx-transfer" : "bx bx-store-alt"} aria-hidden="true" />
                                                {textoAlmacenes(m)}
                                            </span>
                                        </td>
                                        <td data-etiqueta="Motivo" className={`${mov.colMotivo} ${!m.motivo ? mov.sinMotivo : ""}`}>
                                            <span className={registro.recortado} title={m.motivo || undefined}>
                                                {m.motivo || "—"}
                                            </span>
                                        </td>
                                        <td data-etiqueta="Usuario" className={mov.colUsuario}>
                                            <PersonaEnLinea src={m.imgUsuario} nombre={m.usuario} />
                                        </td>
                                        <td data-etiqueta="Fecha" className={mov.colFecha}>
                                            <div className={registro.celdaFecha}>
                                                <strong>{formatoFecha(m.fecha)}</strong>
                                                <small>{formatoHora(m.fecha)}</small>
                                            </div>
                                        </td>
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
