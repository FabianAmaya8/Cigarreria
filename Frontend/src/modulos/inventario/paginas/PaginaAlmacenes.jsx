import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "@/modulos/inventario/estilos/Gestion.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import BarraFiltros, { FiltroInterruptor } from "@/compartido/ui/BarraFiltros";
import Paginador from "@/compartido/ui/Paginador";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { usePaginacion } from "@/compartido/hooks/usePaginacion";
import useProductos from "@/modulos/inventario/hooks/useProductos";
import useAlmacenes from "@/modulos/inventario/hooks/useAlmacenes";
import { normalizar } from "@/compartido/utilidades/texto";
import {
    coincideCodigo,
    imagenProducto,
    nombreUnidadBase,
    textoDesglose,
    totalBase,
} from "@/compartido/utilidades/presentaciones";

/**
 * Inventario y stock (decisión A5): primero se elige el producto; su panel muestra
 * cada presentación con su stock por almacén. Aquí: total en unidades base y
 * total por almacén de cada producto.
 */
export default function PaginaAlmacenes() {
    const { productos, isLoadingProductos, errorProductos } = useProductos();
    const { data: almacenes = [], error: errorAlmacenes } = useAlmacenes();

    const [busqueda, setBusqueda] = useState("");
    const [codigo, setCodigo] = useState("");
    const [categoria, setCategoria] = useState("");
    const [almacen, setAlmacen] = useState("");
    const [existencias, setExistencias] = useState("todos");
    const [soloBajoMinimo, setSoloBajoMinimo] = useState(false);
    const [incluirInactivos, setIncluirInactivos] = useState(false);

    const categorias = useMemo(() => {
        const mapa = new Map();
        productos.forEach((p) => p.marca?.categoria && mapa.set(String(p.marca.categoria.id_categoria), p.marca.categoria.nombre));
        return [...mapa.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    }, [productos]);

    const filtrados = useMemo(() => {
        const termino = normalizar(busqueda);
        const idAlmacen = almacen ? Number(almacen) : undefined;
        return productos.filter((p) => {
            if (!incluirInactivos && !p.activo) return false;
            if (categoria && String(p.marca?.categoria?.id_categoria) !== categoria) return false;
            if (soloBajoMinimo && !p.bajo_minimo) return false;
            const total = totalBase(p, idAlmacen);
            if (existencias === "con" && total <= 0) return false;
            if (existencias === "sin" && total > 0) return false;
            if (!coincideCodigo(p, codigo)) return false;
            if (!termino) return true;
            return [p.nombre, p.marca?.nombre, p.marca?.categoria?.nombre].some((t) => normalizar(t).includes(termino));
        });
    }, [productos, busqueda, codigo, categoria, almacen, existencias, soloBajoMinimo, incluirInactivos]);

    const filtrosActivos = [codigo, categoria, almacen, existencias !== "todos", soloBajoMinimo, incluirInactivos].filter(Boolean).length;
    const paginacion = usePaginacion(
        filtrados,
        12,
        JSON.stringify([busqueda, codigo, categoria, almacen, existencias, soloBajoMinimo, incluirInactivos]),
    );

    const limpiar = () => {
        setCodigo("");
        setCategoria("");
        setAlmacen("");
        setExistencias("todos");
        setSoloBajoMinimo(false);
        setIncluirInactivos(false);
    };

    if (isLoadingProductos) return <Cargando />;
    if (errorProductos) return <MensajeError msg={errorProductos.message} />;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Inventario y stock</h2>
                    <p>Elige un producto para ver y gestionar el stock de cada presentación por almacén.</p>
                </div>
                <Link className={ui.boton} to="/inventario/movimientos">
                    <i className="bx bx-transfer" aria-hidden="true" />
                    Registro de movimientos
                </Link>
            </header>

            {errorAlmacenes && <p className={ui.errorGeneral}>No se pudieron cargar los almacenes: {errorAlmacenes.message}</p>}

            <BarraFiltros
                busqueda={busqueda}
                alBuscar={setBusqueda}
                placeholder="Buscar producto o marca..."
                activos={filtrosActivos}
                alLimpiar={limpiar}
            >
                <input type="search" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Código de barras" aria-label="Código de barras" />
                <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoría">
                    <option value="">Todas las categorías</option>
                    {categorias.map(([id, nombre]) => (
                        <option key={id} value={id}>
                            {nombre}
                        </option>
                    ))}
                </select>
                <select value={almacen} onChange={(e) => setAlmacen(e.target.value)} aria-label="Almacén">
                    <option value="">Todos los almacenes</option>
                    {almacenes.map((a) => (
                        <option key={a.id_almacen} value={a.id_almacen}>
                            {a.nombre}
                        </option>
                    ))}
                </select>
                <select value={existencias} onChange={(e) => setExistencias(e.target.value)} aria-label="Existencias">
                    <option value="todos">Con y sin stock</option>
                    <option value="con">Con stock</option>
                    <option value="sin">Sin stock</option>
                </select>
                <FiltroInterruptor etiqueta="Bajo mínimo" activo={soloBajoMinimo} alCambiar={setSoloBajoMinimo} />
                <FiltroInterruptor etiqueta="Incluir inactivos" activo={incluirInactivos} alCambiar={setIncluirInactivos} />
            </BarraFiltros>

            {filtrados.length === 0 ? (
                <EstadoVacio icono="bx bx-building" titulo="Sin resultados" texto="Prueba con otra búsqueda o quita algunos filtros." />
            ) : (
                <section className={styles.grilla}>
                    {paginacion.visibles.map((producto) => (
                        <TarjetaStock key={producto.id_producto} producto={producto} almacenes={almacenes} idAlmacen={almacen ? Number(almacen) : undefined} />
                    ))}
                </section>
            )}

            <Paginador {...paginacion} />
        </main>
    );
}

function TarjetaStock({ producto, almacenes, idAlmacen }) {
    const unidad = nombreUnidadBase(producto);
    const total = totalBase(producto, idAlmacen);

    return (
        <Link
            to={`/inventario/almacenes/${producto.id_producto}`}
            className={`${styles.tarjeta} ${styles.tarjetaEnlace} ${producto.activo ? "" : styles.tarjetaInactiva}`}
        >
            <div className={styles.cabecera}>
                <div className={styles.imagen}>
                    <ImagenPrevia src={imagenProducto(producto)} alt={producto.nombre} zoom={false} fallback={<i className="bx bx-image" />} />
                </div>
                <div className={styles.titulo}>
                    <h3>{producto.nombre}</h3>
                    <span>
                        {producto.marca?.categoria?.nombre} · {producto.marca?.nombre}
                    </span>
                </div>
            </div>

            {/* El total va en su propia línea: los nombres de unidad pueden ser largos. */}
            <div className={styles.totalLinea}>
                <strong>{total}</strong>
                <span>{unidad}</span>
            </div>

            <div className={styles.etiquetas}>
                {!producto.activo && <Etiqueta tipo="neutro">Inactivo</Etiqueta>}
                {producto.bajo_minimo && (
                    <Etiqueta tipo="peligro" icono="bx bx-error">
                        Bajo mínimo ({producto.stock_minimo})
                    </Etiqueta>
                )}
                {total <= 0 && <Etiqueta tipo="aviso">Sin stock</Etiqueta>}
            </div>

            <div className={styles.metricas}>
                {almacenes.map((a) => (
                    <span key={a.id_almacen}>
                        {a.nombre}: <strong>{totalBase(producto, a.id_almacen)}</strong>
                    </span>
                ))}
            </div>

            <span className={styles.desglose}>{textoDesglose(producto, idAlmacen)}</span>
        </Link>
    );
}
