import { useState, useMemo } from "react";
import useInventario from "@/modulos/inventario/hooks/useInventario";
import Filtro from "@/compartido/componentes/Filtro";
import ModalAjusteStock from "@/modulos/inventario/componentes/ModalAjusteStock";
import ModalTransferirStock from "@/modulos/inventario/componentes/ModalTransferirStock";
import ModalOperacionInventario from "@/modulos/inventario/componentes/ModalOperacionInventario";
import Paginacion from "@/compartido/componentes/Paginacion";
import styles from "@/modulos/inventario/estilos/Inventario.module.scss";
import { Warehouse, ShoppingBasket } from "lucide-react";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { Cargando } from "@/compartido/componentes/Cargando";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import Swal from "sweetalert2";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";

// Unidades base contenidas en las presentaciones selladas de un registro de inventario.
const unidadesSelladas = (item) =>
    (item.presentaciones_selladas || []).reduce((acc, s) => acc + s.cantidad_sellada * s.cantidad_base, 0);

export default function PaginaAlmacenes() {
    const {user} = useSesion();
    const {
        inventario,
        isLoadingInventario,
        errorInventario,
        actualizarStock,
        transferirStock
    } = useInventario();

    const [busqueda, setBusqueda] = useState("");
    const [almacenFiltro, setAlmacenFiltro] = useState("");
    const [productoFiltro, setProductoFiltro] = useState("");
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);

    const [openActualizar, setOpenActualizar] = useState(false);
    const [openTransferir, setOpenTransferir] = useState(false);
    const [itemOperacion, setItemOperacion] = useState(null);
    const [itemSeleccionado, setItemSeleccionado] = useState(null);

    const almacenes = useMemo(() => {
        const set = new Set(inventario.map((i) => i.nombre_almacen));
        return Array.from(set);
    }, [inventario]);

    const productos = useMemo(() => {
        const set = new Set(inventario.map((i) => i.nombre_producto));
        return Array.from(set);
    }, [inventario]);

    const inventarioFiltrado = useMemo(() => {
        if (!inventario) return [];
        let filtrados = inventario;

        if (busqueda) {
            const term = busqueda.toLowerCase();
            filtrados = filtrados.filter(
                (i) =>
                    i.nombre_almacen.toLowerCase().includes(term) ||
                    i.nombre_producto.toLowerCase().includes(term)
            );
        }

        if (almacenFiltro)
            filtrados = filtrados.filter((i) => i.nombre_almacen === almacenFiltro);
        if (productoFiltro)
            filtrados = filtrados.filter((i) => i.nombre_producto === productoFiltro);

        return filtrados;
    }, [inventario, busqueda, almacenFiltro, productoFiltro]);

    const inventarioAgrupado = useMemo(() => {
        if (!inventarioFiltrado.length) return [];

        const agrupado = inventarioFiltrado.reduce((acc, item) => {
            const existente = acc.find((p) => p.id_producto === item.id_producto);

            if (existente) {
                existente.almacenes.push({
                    id_almacen: item.id_almacen,
                    nombre_almacen: item.nombre_almacen,
                    stock: item.stock,
                    id_inventario: item.id_inventario,
                    presentaciones_selladas: item.presentaciones_selladas || [],
                });
                existente.stock_total += item.stock + unidadesSelladas(item);
            } else {
                acc.push({
                    id_producto: item.id_producto,
                    nombre_producto: item.nombre_producto,
                    imagen: item.presentaciones_selladas?.[0]?.imagen || null,
                    almacenes: [
                        {
                            id_almacen: item.id_almacen,
                            nombre_almacen: item.nombre_almacen,
                            stock: item.stock,
                            id_inventario: item.id_inventario,
                            presentaciones_selladas: item.presentaciones_selladas || [],
                        },
                    ],
                    // Unidades base: sueltas + selladas convertidas.
                    stock_total: item.stock + unidadesSelladas(item),
                });
            }

            return acc;
        }, []);

        return agrupado;
    }, [inventarioFiltrado]);

    const handleChangePage = (newPage) => setPage(newPage);
    const handleChangeRowsPerPage = (e) => {
        setRowsPerPage(parseInt(e.target.value, 10));
        setPage(0);
    };

    const handleActualizarStock = (item) => {
        setItemSeleccionado(item);
        setOpenActualizar(true);
    };

    const handleGuardarStock = async ({ id_inventario, stock }) => {
        try {
            await actualizarStock({
                id_inventario,
                data: { stock },
            });
            Swal.fire("Actualizado", "El stock fue actualizado correctamente", "success");
            setOpenActualizar(false);
        } catch (error) {
            Swal.fire("Error", error.message, "error");
        }
    };

    const handleTransferirStock = (item) => {
        setItemSeleccionado(item);
        setOpenTransferir(true);
    };

    const handleGuardarTransferencia = async (formData) => {
        try {
            await transferirStock({
                id_producto: itemSeleccionado.id_producto,
                id_almacen_origen: formData.id_almacen_origen,
                id_almacen_destino: formData.id_almacen_destino,
                cantidad: parseInt(formData.cantidad),
            });
            setOpenTransferir(false);
        } catch (error) {
            console.error(error);
        }
    };

    if (isLoadingInventario) return <Cargando />;
    if (errorInventario) return <MensajeError msg={errorInventario.message} />;

    return (
        <main className={`${styles.Contenedor}`}>
            <h2>Gestión de Inventario</h2>

            <Filtro
                busqueda={busqueda}
                setBusqueda={setBusqueda}
                categoria={almacenFiltro}
                setCategoria={setAlmacenFiltro}
                categorias={almacenes}
                mostrarBusqueda={true}
                mostrarCategoria={true}
            >
                <Paginacion
                    page={page}
                    rowsPerPage={rowsPerPage}
                    total={inventarioAgrupado.length}
                    handleChangePage={handleChangePage}
                    handleChangeRowsPerPage={handleChangeRowsPerPage}
                />
            </Filtro>

            <section className={styles.inventarioGrid}>
                {inventarioAgrupado
                    .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
                    .map((item) => {
                        return <div className={styles.inventarioCard} key={item.id_producto}>
                            <div className={styles.inventarioImagen}>
                                <ImagenPrevia
                                    src={item.imagen}
                                    alt={item.nombre_producto}
                                    loading="lazy"
                                />
                            </div>

                            <h3>{item.nombre_producto}</h3>


                            {item.almacenes.map((a) => (
                                <div key={a.id_almacen} className={styles.inventarioAlmacenRow}>
                                    {a.id_almacen === 1 ? (
                                        <Warehouse size={40} color="var(--azul-500)" />
                                    ) : (
                                        <ShoppingBasket size={40} color="var(--azul-500)" />
                                    )}
                                    <p>
                                        <b>{a.nombre_almacen}</b> {a.stock} sueltas
                                        {a.presentaciones_selladas.filter((s) => s.cantidad_sellada > 0).map((s) => (
                                            <span key={s.id_presentacion}> · {s.cantidad_sellada} {s.nombre_presentacion}</span>
                                        ))}
                                    </p>
                                </div>
                            ))}

                            <p>
                                <b>Stock total (unidades)</b> {item.stock_total}
                            </p>

                            <div className={styles.inventarioAcciones}>
                                {user.rol === 1 ? 
                                    <button
                                        className={styles.btnOutlinePrimary}
                                        onClick={() => handleActualizarStock(item)}
                                    >
                                        Actualizar
                                    </button>
                                :null}
                                <button
                                    className={styles.btnOutlineSecondary}
                                    onClick={() => handleTransferirStock(item)}
                                >
                                    Transferir
                                </button>
                                <button
                                    className={styles.btnOutlineSecondary}
                                    onClick={() => setItemOperacion(item)}
                                >
                                    Presentaciones
                                </button>
                            </div>
                        </div>;
                    })}
            </section>

            {openActualizar && (
                <ModalAjusteStock
                    open={openActualizar}
                    onClose={() => setOpenActualizar(false)}
                    item={itemSeleccionado}
                    onSubmit={handleGuardarStock}
                />
            )}

            {itemOperacion && (
                <ModalOperacionInventario
                    item={itemOperacion}
                    esAdmin={user.rol === 1}
                    onClose={() => setItemOperacion(null)}
                />
            )}

            {openTransferir && (
                <ModalTransferirStock
                    open={openTransferir}
                    onClose={() => setOpenTransferir(false)}
                    item={itemSeleccionado}
                    onSubmit={handleGuardarTransferencia}
                />
            )}
        </main>
    );
}
