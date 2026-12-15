import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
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
import { formatMoney } from "@/compartido/utilidades/formato";
import { normalizar } from "@/compartido/utilidades/texto";
import {
    coincideCodigo,
    imagenProducto,
    nombreUnidadBase,
    presentacionBase,
} from "@/compartido/utilidades/presentaciones";

/** Opciones únicas { id, nombre } ordenadas por nombre. */
function opcionesUnicas(lista, obtener) {
    const mapa = new Map();
    lista.forEach((item) => {
        const opcion = obtener(item);
        if (opcion?.id) mapa.set(opcion.id, opcion.nombre);
    });
    return [...mapa.entries()].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/**
 * Gestión de productos en tarjetas (decisiones A5 y A8). Cada tarjeta abre el
 * panel del producto, donde se editan sus datos y sus presentaciones.
 * Acepta `?marca=ID` (desde Gestión de marcas) y `?categoria=ID`.
 */
export default function PaginaProductos() {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const { productos, isLoadingProductos, errorProductos } = useProductos();

    const [busqueda, setBusqueda] = useState("");
    const [codigo, setCodigo] = useState("");
    const [categoria, setCategoria] = useState(params.get("categoria") || "");
    const [marca, setMarca] = useState(params.get("marca") || "");
    const [estado, setEstado] = useState("todos");
    const [soloBajoMinimo, setSoloBajoMinimo] = useState(false);

    const categorias = useMemo(
        () => opcionesUnicas(productos, (p) => p.marca?.categoria && { id: String(p.marca.categoria.id_categoria), nombre: p.marca.categoria.nombre }),
        [productos],
    );
    const marcas = useMemo(
        () =>
            opcionesUnicas(
                productos.filter((p) => !categoria || String(p.marca?.categoria?.id_categoria) === categoria),
                (p) => p.marca && { id: String(p.marca.id_marca), nombre: p.marca.nombre },
            ),
        [productos, categoria],
    );

    const filtrados = useMemo(() => {
        const termino = normalizar(busqueda);
        const lista = productos.filter((p) => {
            if (categoria && String(p.marca?.categoria?.id_categoria) !== categoria) return false;
            if (marca && String(p.marca?.id_marca ?? p.id_marca) !== marca) return false;
            if (estado === "activos" && !p.activo) return false;
            if (estado === "inactivos" && p.activo) return false;
            if (soloBajoMinimo && !p.bajo_minimo) return false;
            if (!coincideCodigo(p, codigo)) return false;
            if (!termino) return true;
            return [p.nombre, p.marca?.nombre, p.marca?.categoria?.nombre, ...(p.presentaciones || []).map((pr) => pr.nombre)]
                .some((texto) => normalizar(texto).includes(termino));
        });
        if (codigo) {
            lista.sort((a, b) => Number(coincideCodigo(b, codigo, true)) - Number(coincideCodigo(a, codigo, true)));
        }
        return lista;
    }, [productos, busqueda, codigo, categoria, marca, estado, soloBajoMinimo]);

    const filtrosActivos = [codigo, categoria, marca, estado !== "todos", soloBajoMinimo].filter(Boolean).length;
    const paginacion = usePaginacion(
        filtrados,
        12,
        JSON.stringify([busqueda, codigo, categoria, marca, estado, soloBajoMinimo]),
    );

    const limpiar = () => {
        setCodigo("");
        setCategoria("");
        setMarca("");
        setEstado("todos");
        setSoloBajoMinimo(false);
    };

    // El código escaneado reemplaza el texto buscado: se quiere ver ese producto.
    const alEscanear = (leido) => {
        setBusqueda("");
        setCodigo(leido);
    };

    if (isLoadingProductos) return <Cargando />;
    if (errorProductos) return <MensajeError msg={errorProductos.message} />;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Gestión de Productos</h2>
                    <p>{filtrados.length} de {productos.length} producto(s)</p>
                </div>
            </header>

            <BarraFiltros
                busqueda={busqueda}
                alBuscar={setBusqueda}
                alEscanear={alEscanear}
                placeholder="Buscar producto, marca o presentación..."
                activos={filtrosActivos}
                alLimpiar={limpiar}
                acciones={
                    <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={() => navigate("/inventario/crear-producto")}>
                        <i className="bx bx-plus" aria-hidden="true" />
                        Crear producto
                    </button>
                }
            >
                <input
                    type="search"
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                    placeholder="Código de barras"
                    aria-label="Código de barras"
                />
                <select
                    value={categoria}
                    onChange={(e) => {
                        setCategoria(e.target.value);
                        setMarca("");
                    }}
                    aria-label="Categoría"
                >
                    <option value="">Todas las categorías</option>
                    {categorias.map((c) => (
                        <option key={c.id} value={c.id}>
                            {c.nombre}
                        </option>
                    ))}
                </select>
                <select value={marca} onChange={(e) => setMarca(e.target.value)} aria-label="Marca">
                    <option value="">Todas las marcas</option>
                    {marcas.map((m) => (
                        <option key={m.id} value={m.id}>
                            {m.nombre}
                        </option>
                    ))}
                </select>
                <select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
                    <option value="todos">Activos e inactivos</option>
                    <option value="activos">Solo activos</option>
                    <option value="inactivos">Solo inactivos</option>
                </select>
                <FiltroInterruptor etiqueta="Bajo mínimo" activo={soloBajoMinimo} alCambiar={setSoloBajoMinimo} />
            </BarraFiltros>

            {filtrados.length === 0 ? (
                <EstadoVacio
                    icono="bx bx-box"
                    titulo={productos.length ? "Sin resultados" : "Aún no hay productos"}
                    texto={productos.length ? "Prueba con otra búsqueda o quita algunos filtros." : "Crea el primero desde «Crear producto»."}
                />
            ) : (
                <section className={styles.grilla}>
                    {paginacion.visibles.map((producto) => (
                        <TarjetaProducto key={producto.id_producto} producto={producto} />
                    ))}
                </section>
            )}

            <Paginador {...paginacion} />
        </main>
    );
}

function TarjetaProducto({ producto }) {
    const base = presentacionBase(producto);
    const unidad = nombreUnidadBase(producto);
    const cantidadPresentaciones = (producto.presentaciones || []).length;

    return (
        <Link
            to={`/inventario/productos/${producto.id_producto}`}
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

            <div className={styles.etiquetas}>
                {!producto.activo && <Etiqueta tipo="neutro">Inactivo</Etiqueta>}
                {producto.bajo_minimo && (
                    <Etiqueta tipo="peligro" icono="bx bx-error">
                        Bajo mínimo
                    </Etiqueta>
                )}
                {base && base.permite_venta === false && <Etiqueta tipo="aviso">{base.nombre} no se vende suelta</Etiqueta>}
            </div>

            <div className={styles.metricas}>
                <span>
                    Stock: <strong>{producto.stock_actual}</strong> {unidad}
                </span>
                <span>
                    <strong>{cantidadPresentaciones}</strong> presentación(es)
                </span>
                {base?.permite_venta !== false && base && (
                    <span>
                        {base.nombre}: <strong>{formatMoney(base.precio_venta)}</strong>
                    </span>
                )}
            </div>
        </Link>
    );
}
