import { useState, useMemo } from "react";
import Swal from "sweetalert2";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { Cargando } from "@/compartido/componentes/Cargando";
import useCategorias from "@/modulos/inventario/hooks/useCategorias";
import FormularioCategoria from "@/modulos/inventario/componentes/FormularioCategoria";
import Filtro from "@/compartido/componentes/Filtro";
import Paginacion from "@/compartido/componentes/Paginacion";
import styles from "@/modulos/inventario/estilos/Inventario.module.scss";

export default function PaginaCategorias() {
    const { categorias, isLoadingCategorias, errorCategorias, crearCategoria, actualizarCategoria } =
        useCategorias();

    const [open, setOpen] = useState(false);
    const [modoEdicion, setModoEdicion] = useState(false);
    const [categoriaSeleccionada, setCategoriaSeleccionada] = useState(null);
    const [busqueda, setBusqueda] = useState("");
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(5);

    // 🔹 Filtrado
    const categoriasFiltradas = useMemo(() => {
        if (!categorias) return [];
        const termino = busqueda.toLowerCase();
        return categorias.filter(
            (c) =>
                c.nombre.toLowerCase().includes(termino) ||
                c.descripcion?.toLowerCase().includes(termino)
        );
    }, [categorias, busqueda]);

    // 🔹 Paginación
    const handleChangePage = (newPage) => setPage(newPage);
    const handleChangeRowsPerPage = (e) => {
        setRowsPerPage(parseInt(e.target.value, 10));
        setPage(0);
    };

    // 🔹 Modal
    const handleOpen = (categoria = null) => {
        setModoEdicion(!!categoria);
        setCategoriaSeleccionada(categoria);
        setOpen(true);
    };
    const handleClose = () => setOpen(false);

    // 🔹 Guardar categoría
    const handleGuardar = async (form) => {
        try {
            if (modoEdicion) {
                await actualizarCategoria({ id: categoriaSeleccionada.id_categoria, data: form });
                Swal.fire("Actualizado", "La categoría fue actualizada correctamente", "success");
            } else {
                await crearCategoria(form);
                Swal.fire("Creado", "La categoría fue creada correctamente", "success");
            }
            handleClose();
        } catch (error) {
            Swal.fire("Error", error.message, "error");
        }
    };

    const categoriasPaginadas = categoriasFiltradas.slice(
        page * rowsPerPage,
        page * rowsPerPage + rowsPerPage
    );

    if (isLoadingCategorias) return <Cargando />;
    if (errorCategorias) return <MensajeError msg={errorCategorias.message} />;

    return (
        <main className={styles.Contenedor}>
            <h2>Gestión de Categorías</h2>

            <Filtro
                busqueda={busqueda}
                setBusqueda={setBusqueda}
            >
                <Paginacion
                    page={page}
                    rowsPerPage={rowsPerPage}
                    total={categoriasFiltradas.length}
                    handleChangePage={handleChangePage}
                    handleChangeRowsPerPage={handleChangeRowsPerPage}
                />
            </Filtro>

            <section className={styles.TablaSection}>
                <div className={styles.Header}>
                    <button onClick={() => handleOpen()}>
                        <i className="bx bx-plus"></i>
                        Nueva Categoría
                    </button>
                </div>

                <div className={styles.tablaWrapper}>
                    <table>
                        <thead>
                            <tr>
                                <th>Nombre</th>
                                <th>Descripción</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {categoriasPaginadas.map((c) => (
                                <tr key={c.id_categoria}>
                                    <td data-label="Nombre">{c.nombre}</td>
                                    <td data-label="Descripción">{c.descripcion || "—"}</td>
                                    <td data-label="Acciones">
                                        <div className={styles.acciones}>
                                            <button
                                                className={styles.tablaAccionesBtn}
                                                onClick={() => handleOpen(c)}
                                            >
                                                <i className="bx bx-edit"></i>
                                                Editar
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            {open && (
                <FormularioCategoria
                    open={open}
                    onClose={handleClose}
                    onSubmit={handleGuardar}
                    modoEdicion={modoEdicion}
                    categoria={categoriaSeleccionada}
                />
            )}
        </main>
    );
}
