import { useMemo, useState } from "react";
import styles from "@/modulos/catalogo/estilos/PaginaCatalogo.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import BarraFiltros, { FiltroInterruptor } from "@/compartido/ui/BarraFiltros";
import Paginador from "@/compartido/ui/Paginador";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { usePaginacion } from "@/compartido/hooks/usePaginacion";
import { useCatalogoProductos } from "@/modulos/catalogo/hooks/useCatalogo";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { formatMoney } from "@/compartido/utilidades/formato";
import { normalizar } from "@/compartido/utilidades/texto";
import {
    coincideCodigo,
    esVendible,
    etiquetasPresentacion,
    imagenProducto,
    presentacionesOrdenadas,
    textoEquivalencia,
} from "@/compartido/utilidades/presentaciones";

/**
 * Catálogo (decisiones A1–A4): una tarjeta por producto con todas sus presentaciones.
 * Cliente: solo presentaciones activas y vendibles, con "Disponible / Agotado".
 * Personal: todas, con etiquetas (No vendible, Inactiva) y código de barras.
 */
export default function PaginaCatalogo() {
    const { user } = useSesion();
    const esPersonal = user?.rol === 1 || user?.rol === 2;
    const { data: productos = [], isLoading, error } = useCatalogoProductos(user.rol);

    const [busqueda, setBusqueda] = useState("");
    const [codigo, setCodigo] = useState("");
    const [categoria, setCategoria] = useState("");
    const [marca, setMarca] = useState("");
    const [soloVendibles, setSoloVendibles] = useState(false);

    const categorias = useMemo(
        () => [...new Set(productos.map((p) => p.marca?.categoria?.nombre).filter(Boolean))].sort(),
        [productos],
    );
    const marcas = useMemo(
        () =>
            [
                ...new Set(
                    productos
                        .filter((p) => !categoria || p.marca?.categoria?.nombre === categoria)
                        .map((p) => p.marca?.nombre)
                        .filter(Boolean),
                ),
            ].sort(),
        [productos, categoria],
    );

    const filtrados = useMemo(() => {
        const termino = normalizar(busqueda);
        const lista = productos
            .map((producto) => ({
                ...producto,
                // Con "solo vendibles" el personal ve lo mismo que un cliente.
                visibles: presentacionesOrdenadas(producto).filter((p) => !soloVendibles || esVendible(p)),
            }))
            .filter((producto) => {
                if (soloVendibles && (producto.activo === false || !producto.visibles.length)) return false;
                if (categoria && producto.marca?.categoria?.nombre !== categoria) return false;
                if (marca && producto.marca?.nombre !== marca) return false;
                if (esPersonal && !coincideCodigo(producto, codigo)) return false;
                if (!termino) return true;
                const textos = [
                    producto.nombre,
                    producto.marca?.nombre,
                    producto.marca?.categoria?.nombre,
                    ...producto.visibles.map((p) => p.nombre),
                ];
                return textos.some((texto) => normalizar(texto).includes(termino));
            });

        // Con un código exacto, ese producto va primero.
        if (codigo) {
            lista.sort((a, b) => Number(coincideCodigo(b, codigo, true)) - Number(coincideCodigo(a, codigo, true)));
        }
        return lista;
    }, [productos, busqueda, codigo, categoria, marca, soloVendibles, esPersonal]);

    const filtrosActivos = [codigo, categoria, marca, soloVendibles].filter(Boolean).length;
    const paginacion = usePaginacion(
        filtrados,
        12,
        JSON.stringify([busqueda, codigo, categoria, marca, soloVendibles]),
    );

    const limpiar = () => {
        setCodigo("");
        setCategoria("");
        setMarca("");
        setSoloVendibles(false);
    };

    // El código escaneado reemplaza el texto buscado: se quiere ver ese producto.
    const alEscanear = (leido) => {
        setBusqueda("");
        setCodigo(leido);
    };

    if (isLoading) return <Cargando />;
    if (error) return <MensajeError msg={error.message || "Ocurrió un error al cargar los productos"} />;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Catálogo</h2>
                    <p>{filtrados.length} producto(s)</p>
                </div>
            </header>

            <BarraFiltros
                busqueda={busqueda}
                alBuscar={setBusqueda}
                alEscanear={esPersonal ? alEscanear : undefined}
                placeholder="Buscar producto, marca o presentación..."
                activos={filtrosActivos}
                alLimpiar={limpiar}
            >
                {esPersonal && (
                    <input
                        type="search"
                        className={styles.campoCodigo}
                        value={codigo}
                        onChange={(e) => setCodigo(e.target.value)}
                        placeholder="Código de barras"
                        aria-label="Código de barras"
                    />
                )}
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
                        <option key={c} value={c}>
                            {c}
                        </option>
                    ))}
                </select>
                <select value={marca} onChange={(e) => setMarca(e.target.value)} aria-label="Marca">
                    <option value="">Todas las marcas</option>
                    {marcas.map((m) => (
                        <option key={m} value={m}>
                            {m}
                        </option>
                    ))}
                </select>
                {esPersonal && (
                    <FiltroInterruptor etiqueta="Solo vendibles" activo={soloVendibles} alCambiar={setSoloVendibles} />
                )}
            </BarraFiltros>

            {filtrados.length === 0 ? (
                <EstadoVacio
                    icono="bx bx-store"
                    titulo={productos.length ? "Sin resultados" : "Aún no hay productos"}
                    texto={productos.length ? "Prueba con otra búsqueda o quita algunos filtros." : undefined}
                />
            ) : (
                <section className={styles.grilla}>
                    {paginacion.visibles.map((producto) => (
                        <TarjetaProducto key={producto.id_producto} producto={producto} esPersonal={esPersonal} />
                    ))}
                </section>
            )}

            <Paginador {...paginacion} />
        </main>
    );
}

function TarjetaProducto({ producto, esPersonal }) {
    const presentaciones = producto.visibles;

    return (
        <article className={`${styles.tarjeta} ${producto.activo === false ? styles.inactivo : ""}`}>
            <header className={styles.cabecera}>
                <div className={styles.imagen}>
                    <ImagenPrevia src={imagenProducto(producto)} alt={producto.nombre} fallback={<i className="bx bx-image" />} />
                </div>
                <div className={styles.titulo}>
                    <h3>{producto.nombre}</h3>
                    <span>
                        {producto.marca?.categoria?.nombre} · {producto.marca?.nombre}
                    </span>
                    {esPersonal && producto.activo === false && <Etiqueta tipo="neutro">Producto inactivo</Etiqueta>}
                </div>
            </header>

            {producto.descripcion && <p className={styles.descripcion}>{producto.descripcion}</p>}

            <ul className={styles.presentaciones}>
                {presentaciones.map((presentacion) => (
                    <li key={presentacion.id_presentacion} className={styles.presentacion}>
                        <div className={styles.miniatura}>
                            <ImagenPrevia
                                src={presentacion.imagen}
                                alt={`${producto.nombre} · ${presentacion.nombre}`}
                                fallback={<i className="bx bx-package" />}
                            />
                        </div>
                        <div className={styles.datos}>
                            <strong>{presentacion.nombre}</strong>
                            <small>
                                {textoEquivalencia(presentacion, producto)}
                                {esPersonal && presentacion.codigo_barras && ` · ${presentacion.codigo_barras}`}
                            </small>
                            {esPersonal && (
                                <span className={styles.etiquetas}>
                                    {etiquetasPresentacion(presentacion)
                                        .filter((e) => e.texto !== "Unidad base")
                                        .map((e) => (
                                            <Etiqueta key={e.texto} tipo={e.tipo}>
                                                {e.texto}
                                            </Etiqueta>
                                        ))}
                                </span>
                            )}
                        </div>
                        <div className={styles.precio}>
                            <strong>{formatMoney(presentacion.precio_venta)}</strong>
                            {/* Lo que no se vende no muestra disponibilidad (ya lleva la etiqueta "No vendible"). */}
                            {!esVendible(presentacion) ? null : presentacion.disponible ? (
                                <Etiqueta tipo="exito">Disponible</Etiqueta>
                            ) : (
                                <Etiqueta tipo="peligro">Agotado</Etiqueta>
                            )}
                        </div>
                    </li>
                ))}
            </ul>
        </article>
    );
}
