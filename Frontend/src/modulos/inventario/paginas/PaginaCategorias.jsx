import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "@/modulos/inventario/estilos/Gestion.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { Cargando } from "@/compartido/componentes/Cargando";
import BarraFiltros from "@/compartido/ui/BarraFiltros";
import Paginador from "@/compartido/ui/Paginador";
import { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { usePaginacion } from "@/compartido/hooks/usePaginacion";
import useCategorias from "@/modulos/inventario/hooks/useCategorias";
import FormularioCategoria from "@/modulos/inventario/componentes/FormularioCategoria";
import { normalizar } from "@/compartido/utilidades/texto";
import { notificar } from "@/compartido/utilidades/notificaciones";

/**
 * Gestión de categorías en tarjetas (decisión A5). Al tocar una categoría se
 * abren sus marcas; el lápiz edita la categoría.
 */
export default function PaginaCategorias() {
    const { categorias, marcas, isLoadingCategorias, errorCategorias, crearCategoria, actualizarCategoria } = useCategorias();

    const [busqueda, setBusqueda] = useState("");
    // undefined: cerrado · null: nueva · objeto: edición
    const [categoriaEditada, setCategoriaEditada] = useState(undefined);

    const marcasPorCategoria = useMemo(() => {
        const conteo = {};
        marcas.forEach((m) => {
            const id = m.categoria?.id_categoria;
            conteo[id] = (conteo[id] || 0) + 1;
        });
        return conteo;
    }, [marcas]);

    const filtradas = useMemo(() => {
        const termino = normalizar(busqueda);
        return categorias
            .filter((c) => !termino || normalizar(c.nombre).includes(termino) || normalizar(c.descripcion).includes(termino))
            .sort((a, b) => a.nombre.localeCompare(b.nombre));
    }, [categorias, busqueda]);

    const paginacion = usePaginacion(filtradas, 24, busqueda);

    const guardar = async (datos) => {
        if (categoriaEditada) {
            await actualizarCategoria({ id: categoriaEditada.id_categoria, data: datos });
            notificar("Categoría actualizada");
        } else {
            await crearCategoria(datos);
            notificar("Categoría creada");
        }
        setCategoriaEditada(undefined);
    };

    if (isLoadingCategorias) return <Cargando />;
    if (errorCategorias) return <MensajeError msg={errorCategorias.message} />;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Gestión de Categorías</h2>
                    <p>{filtradas.length} categoría(s)</p>
                </div>
            </header>

            <BarraFiltros
                busqueda={busqueda}
                alBuscar={setBusqueda}
                placeholder="Buscar categoría..."
                acciones={
                    <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={() => setCategoriaEditada(null)}>
                        <i className="bx bx-plus" aria-hidden="true" />
                        Nueva categoría
                    </button>
                }
            />

            {filtradas.length === 0 ? (
                <EstadoVacio icono="bx bx-category" titulo={categorias.length ? "Sin resultados" : "Aún no hay categorías"} />
            ) : (
                <section className={styles.grillaCompacta}>
                    {paginacion.visibles.map((categoria) => (
                        <article key={categoria.id_categoria} className={`${styles.tarjeta} ${styles.tarjetaEnlace}`}>
                            <Link
                                to={`/inventario/marcas?categoria=${categoria.id_categoria}`}
                                className={styles.enlaceInterno}
                                title="Ver marcas de la categoría"
                            >
                                <div className={styles.titulo}>
                                    <h3>{categoria.nombre}</h3>
                                    {categoria.descripcion && <span>{categoria.descripcion}</span>}
                                </div>
                                <span className={styles.metricas}>
                                    <span>
                                        <strong>{marcasPorCategoria[categoria.id_categoria] || 0}</strong> marca(s)
                                    </span>
                                </span>
                            </Link>
                            <button
                                type="button"
                                className={`${ui.boton} ${ui.icono} ${styles.botonEsquina}`}
                                onClick={() => setCategoriaEditada(categoria)}
                                title="Editar categoría"
                                aria-label={`Editar ${categoria.nombre}`}
                            >
                                <i className="bx bx-edit" aria-hidden="true" />
                            </button>
                        </article>
                    ))}
                </section>
            )}

            <Paginador {...paginacion} opciones={[24, 48, 96]} />

            {categoriaEditada !== undefined && (
                <FormularioCategoria
                    open
                    onClose={() => setCategoriaEditada(undefined)}
                    onSubmit={guardar}
                    modoEdicion={Boolean(categoriaEditada)}
                    categoria={categoriaEditada}
                    existentes={categorias}
                />
            )}
        </main>
    );
}
