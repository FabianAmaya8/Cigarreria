import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import styles from "@/modulos/inventario/estilos/Gestion.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { Cargando } from "@/compartido/componentes/Cargando";
import BarraFiltros from "@/compartido/ui/BarraFiltros";
import Paginador from "@/compartido/ui/Paginador";
import { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { usePaginacion } from "@/compartido/hooks/usePaginacion";
import useCategorias from "@/modulos/inventario/hooks/useCategorias";
import useProductos from "@/modulos/inventario/hooks/useProductos";
import FormularioMarca from "@/modulos/inventario/componentes/FormularioMarca";
import { normalizar } from "@/compartido/utilidades/texto";
import { notificar } from "@/compartido/utilidades/notificaciones";

/**
 * Gestión de marcas en tarjetas (decisión A5). Al tocar una marca se abren sus
 * productos; el lápiz edita la marca. Acepta `?categoria=ID`.
 */
export default function PaginaMarcas() {
    const [params] = useSearchParams();
    const { marcas, categorias, isLoadingMarcas, errorMarcas, crearMarca, actualizarMarca } = useCategorias();
    const { productos } = useProductos();

    const [busqueda, setBusqueda] = useState("");
    const [categoria, setCategoria] = useState(params.get("categoria") || "");
    // undefined: cerrado · null: nueva · objeto: edición
    const [marcaEditada, setMarcaEditada] = useState(undefined);

    const productosPorMarca = useMemo(() => {
        const conteo = {};
        productos.forEach((p) => {
            const id = p.marca?.id_marca ?? p.id_marca;
            conteo[id] = (conteo[id] || 0) + 1;
        });
        return conteo;
    }, [productos]);

    const filtradas = useMemo(() => {
        const termino = normalizar(busqueda);
        return marcas
            .filter((m) => !categoria || String(m.categoria?.id_categoria) === categoria)
            .filter((m) => !termino || normalizar(m.nombre).includes(termino) || normalizar(m.categoria?.nombre).includes(termino))
            .sort((a, b) => a.nombre.localeCompare(b.nombre));
    }, [marcas, busqueda, categoria]);

    const paginacion = usePaginacion(filtradas, 24, JSON.stringify([busqueda, categoria]));

    const guardar = async (datos) => {
        if (marcaEditada) {
            await actualizarMarca({ id: marcaEditada.id_marca, data: datos });
            notificar("Marca actualizada");
        } else {
            await crearMarca(datos);
            notificar("Marca creada");
        }
        setMarcaEditada(undefined);
    };

    if (isLoadingMarcas) return <Cargando />;
    if (errorMarcas) return <MensajeError msg={errorMarcas.message} />;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Gestión de Marcas</h2>
                    <p>{filtradas.length} marca(s)</p>
                </div>
            </header>

            <BarraFiltros
                busqueda={busqueda}
                alBuscar={setBusqueda}
                placeholder="Buscar marca o categoría..."
                activos={categoria ? 1 : 0}
                alLimpiar={() => setCategoria("")}
                acciones={
                    <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={() => setMarcaEditada(null)}>
                        <i className="bx bx-plus" aria-hidden="true" />
                        Nueva marca
                    </button>
                }
            >
                <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoría">
                    <option value="">Todas las categorías</option>
                    {categorias.map((c) => (
                        <option key={c.id_categoria} value={c.id_categoria}>
                            {c.nombre}
                        </option>
                    ))}
                </select>
            </BarraFiltros>

            {filtradas.length === 0 ? (
                <EstadoVacio icono="bx bx-label" titulo={marcas.length ? "Sin resultados" : "Aún no hay marcas"} />
            ) : (
                <section className={styles.grillaCompacta}>
                    {paginacion.visibles.map((marca) => (
                        <article key={marca.id_marca} className={`${styles.tarjeta} ${styles.tarjetaEnlace}`}>
                            <Link to={`/inventario/productos?marca=${marca.id_marca}`} className={styles.enlaceInterno} title="Ver productos de la marca">
                                <div className={styles.titulo}>
                                    <h3>{marca.nombre}</h3>
                                    <span>{marca.categoria?.nombre || "Sin categoría"}</span>
                                </div>
                                <span className={styles.metricas}>
                                    <span>
                                        <strong>{productosPorMarca[marca.id_marca] || 0}</strong> producto(s)
                                    </span>
                                </span>
                            </Link>
                            <button
                                type="button"
                                className={`${ui.boton} ${ui.icono} ${styles.botonEsquina}`}
                                onClick={() => setMarcaEditada(marca)}
                                title="Editar marca"
                                aria-label={`Editar ${marca.nombre}`}
                            >
                                <i className="bx bx-edit" aria-hidden="true" />
                            </button>
                        </article>
                    ))}
                </section>
            )}

            <Paginador {...paginacion} opciones={[24, 48, 96]} />

            {marcaEditada !== undefined && (
                <FormularioMarca
                    open
                    onClose={() => setMarcaEditada(undefined)}
                    onSubmit={guardar}
                    modoEdicion={Boolean(marcaEditada)}
                    marca={marcaEditada}
                    categorias={categorias}
                    categoriaInicial={categoria ? Number(categoria) : ""}
                    existentes={marcas}
                />
            )}
        </main>
    );
}
