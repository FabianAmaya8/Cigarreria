import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { Cargando } from "@/compartido/componentes/Cargando";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import useCategorias from "@/modulos/inventario/hooks/useCategorias";
import useProductos from "@/modulos/inventario/hooks/useProductos";
import FormularioCategoria from "@/modulos/inventario/componentes/FormularioCategoria";
import FormularioMarca from "@/modulos/inventario/componentes/FormularioMarca";
import FormularioProducto from "@/modulos/inventario/componentes/FormularioProducto";
import { normalizar } from "@/compartido/utilidades/texto";
import { formatMoney } from "@/compartido/utilidades/formato";
import { confirmar, notificar } from "@/compartido/utilidades/notificaciones";
import { imagenProducto, presentacionBase } from "@/compartido/utilidades/presentaciones";
import styles from "@/modulos/inventario/estilos/Inventario.module.scss";

/**
 * Recorrido para crear productos: categoría → marca → crear producto.
 * La posición vive en la URL (?categoria=1&marca=4), así el botón «atrás» y recargar funcionan.
 * Al crear el producto (su unidad base) se puede entrar a su panel para agregar
 * presentaciones (decisión A8); las tarjetas de productos también abren el panel.
 */
export default function PaginaCrearProducto() {
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const {
        categorias,
        marcas,
        isLoadingCategorias,
        isLoadingMarcas,
        errorCategorias,
        errorMarcas,
        crearCategoria,
        actualizarCategoria,
        crearMarca,
        actualizarMarca,
    } = useCategorias();
    const { productos, crearProducto } = useProductos();

    const [busqueda, setBusqueda] = useState("");
    const [modal, setModal] = useState(null); // { tipo: "categoria" | "marca" | "producto", registro? }

    const marcaActual =
        marcas.find(
            (m) => m.id_marca === (Number(params.get("marca")) || null),
        ) || null;
    const categoriaActual =
        categorias.find(
            (c) =>
                c.id_categoria ===
                (marcaActual?.categoria?.id_categoria ??
                    (Number(params.get("categoria")) || null)),
        ) || null;

    const irA = (categoria, marca) => {
        const nuevo = {};
        if (categoria) nuevo.categoria = categoria;
        if (marca) nuevo.marca = marca;
        setParams(nuevo);
        setBusqueda("");
    };

    const marcasDeCategoria = useMemo(
        () =>
            marcas.filter(
                (m) =>
                    m.categoria?.id_categoria === categoriaActual?.id_categoria,
            ),
        [marcas, categoriaActual],
    );

    const productosDeMarca = useMemo(
        () =>
            productos.filter(
                (p) =>
                    (p.id_marca ?? p.marca?.id_marca) === marcaActual?.id_marca,
            ),
        [productos, marcaActual],
    );

    const filtrar = (lista) => {
        const termino = normalizar(busqueda);
        return termino
            ? lista.filter((item) => normalizar(item.nombre).includes(termino))
            : lista;
    };

    // ===== Guardados (los formularios muestran los errores del backend y siguen abiertos) =====
    const guardarCategoria = async (datos) => {
        if (modal.registro) {
            await actualizarCategoria({
                id: modal.registro.id_categoria,
                data: datos,
            });
            setModal(null);
            notificar("Categoría actualizada");
            return;
        }
        const creada = await crearCategoria(datos);
        setModal(null);
        notificar("Categoría creada");
        if (creada?.id_categoria) irA(creada.id_categoria);
    };

    const guardarMarca = async (datos) => {
        if (modal.registro) {
            await actualizarMarca({ id: modal.registro.id_marca, data: datos });
            setModal(null);
            notificar("Marca actualizada");
            return;
        }
        const creada = await crearMarca(datos);
        setModal(null);
        notificar("Marca creada");
        irA(datos.id_categoria, creada?.id_marca);
    };

    const guardarProducto = async (datos, continuar) => {
        const creado = await crearProducto(datos);
        if (continuar) {
            notificar("Producto creado");
            return;
        }
        setModal(null);
        const irAlProducto = await confirmar({
            icono: "success",
            titulo: "Producto creado",
            texto: "¿Quieres abrir el producto para agregar sus presentaciones (six pack, paca, medio...)?",
            textoConfirmar: "Ir al producto",
            textoCancelar: "Quedarme aquí",
        });
        if (irAlProducto && creado?.id_producto) navigate(`/inventario/productos/${creado.id_producto}`);
    };

    if (isLoadingCategorias || isLoadingMarcas) return <Cargando />;
    if (errorCategorias || errorMarcas)
        return <MensajeError msg={(errorCategorias || errorMarcas).message} />;

    const nivel = marcaActual ? 3 : categoriaActual ? 2 : 1;

    return (
        <main className={styles.FlujoContenedor}>
            <h2 className={styles.FlujoTitulo}>Crear Producto</h2>

            <nav className={styles.Migas} aria-label="Ubicación">
                <button onClick={() => irA()} disabled={nivel === 1}>
                    Categorías
                </button>
                {categoriaActual && (
                    <>
                        <span>›</span>
                        <button
                            onClick={() => irA(categoriaActual.id_categoria)}
                            disabled={nivel === 2}
                        >
                            {categoriaActual.nombre}
                        </button>
                    </>
                )}
                {marcaActual && (
                    <>
                        <span>›</span>
                        <span className={styles.MigaActual}>
                            {marcaActual.nombre}
                        </span>
                    </>
                )}
            </nav>

            {/* ===== Nivel 1: categorías ===== */}
            {nivel === 1 && (
                <>
                    <div className={styles.FlujoBarra}>
                        <label>
                            Buscar categoría
                            <input
                                type="text"
                                placeholder="Buscar..."
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                            />
                        </label>
                        <button
                            className={styles.BtnPrincipal}
                            onClick={() => setModal({ tipo: "categoria" })}
                        >
                            <i className="bx bx-plus"></i>
                            Nueva categoría
                        </button>
                    </div>

                    <section className={styles.FlujoGrid}>
                        {filtrar(categorias).map((c) => (
                            <div
                                className={styles.FlujoItem}
                                key={c.id_categoria}
                            >
                                <button
                                    className={styles.FlujoCard}
                                    onClick={() => irA(c.id_categoria)}
                                >
                                    <h3>{c.nombre}</h3>
                                    <small>
                                        {
                                            marcas.filter(
                                                (m) =>
                                                    m.categoria
                                                        ?.id_categoria ===
                                                    c.id_categoria,
                                            ).length
                                        }{" "}
                                        marcas
                                    </small>
                                </button>
                                <button
                                    className={styles.FlujoEditar}
                                    title="Editar categoría"
                                    onClick={() =>
                                        setModal({
                                            tipo: "categoria",
                                            registro: c,
                                        })
                                    }
                                >
                                    <i className="bx bx-edit"></i>
                                </button>
                            </div>
                        ))}
                    </section>
                    {!filtrar(categorias).length && (
                        <p className={styles.FlujoVacio}>
                            No hay categorías que coincidan. Crea una nueva.
                        </p>
                    )}
                </>
            )}

            {/* ===== Nivel 2: marcas de la categoría ===== */}
            {nivel === 2 && (
                <>
                    <div className={styles.FlujoBarra}>
                        <label>
                            Buscar marca en {categoriaActual.nombre}
                            <input
                                type="text"
                                placeholder="Buscar..."
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                            />
                        </label>
                        <button
                            className={styles.BtnPrincipal}
                            onClick={() => setModal({ tipo: "marca" })}
                        >
                            <i className="bx bx-plus"></i>
                            Nueva marca
                        </button>
                    </div>

                    <section className={styles.FlujoGrid}>
                        {filtrar(marcasDeCategoria).map((m) => (
                            <div className={styles.FlujoItem} key={m.id_marca}>
                                <button
                                    className={styles.FlujoCard}
                                    onClick={() =>
                                        irA(
                                            categoriaActual.id_categoria,
                                            m.id_marca,
                                        )
                                    }
                                >
                                    <h3>{m.nombre}</h3>
                                    <small>
                                        {
                                            productos.filter(
                                                (p) =>
                                                    (p.id_marca ??
                                                        p.marca?.id_marca) ===
                                                    m.id_marca,
                                            ).length
                                        }{" "}
                                        productos
                                    </small>
                                </button>
                                <button
                                    className={styles.FlujoEditar}
                                    title="Editar marca"
                                    onClick={() =>
                                        setModal({ tipo: "marca", registro: m })
                                    }
                                >
                                    <i className="bx bx-edit"></i>
                                </button>
                            </div>
                        ))}
                    </section>
                    {!filtrar(marcasDeCategoria).length && (
                        <p className={styles.FlujoVacio}>
                            Esta categoría aún no tiene marcas que coincidan.
                        </p>
                    )}
                </>
            )}

            {/* ===== Nivel 3: dentro de la marca ===== */}
            {nivel === 3 && (
                <>
                    <div className={styles.FlujoBarra}>
                        <p className={styles.FlujoResumen}>
                            {productosDeMarca.length} producto(s) registrados en{" "}
                            <b>{marcaActual.nombre}</b>
                        </p>
                        <button
                            className={styles.BtnPrincipal}
                            onClick={() => setModal({ tipo: "producto" })}
                        >
                            <i className="bx bx-plus"></i>
                            Crear producto
                        </button>
                    </div>

                    <section className={styles.FlujoProductos}>
                        {productosDeMarca.map((p) => {
                            const base = presentacionBase(p);
                            return (
                                <Link
                                    className={styles.FlujoProducto}
                                    key={p.id_producto}
                                    to={`/inventario/productos/${p.id_producto}`}
                                    title="Abrir el producto y sus presentaciones"
                                >
                                    <div className={styles.FlujoProductoImg}>
                                        <ImagenPrevia
                                            src={imagenProducto(p)}
                                            alt={p.nombre}
                                            zoom={false}
                                        />
                                    </div>
                                    <span className={styles.FlujoProductoNombre}>
                                        {p.nombre}
                                    </span>
                                    <span>
                                        {base?.permite_venta === false
                                            ? `${base.nombre}: no se vende suelta`
                                            : formatMoney(base?.precio_venta)}
                                    </span>
                                    <small>{(p.presentaciones || []).length} presentación(es)</small>
                                </Link>
                            );
                        })}
                    </section>
                </>
            )}

            {modal?.tipo === "categoria" && (
                <FormularioCategoria
                    open
                    onClose={() => setModal(null)}
                    onSubmit={guardarCategoria}
                    modoEdicion={!!modal.registro}
                    categoria={modal.registro}
                    existentes={categorias}
                />
            )}

            {modal?.tipo === "marca" && (
                <FormularioMarca
                    open
                    onClose={() => setModal(null)}
                    onSubmit={guardarMarca}
                    modoEdicion={!!modal.registro}
                    marca={modal.registro}
                    categorias={categorias}
                    categoriaInicial={categoriaActual?.id_categoria}
                    existentes={marcas}
                />
            )}

            {modal?.tipo === "producto" && (
                <FormularioProducto
                    open
                    permitirOtro
                    onClose={() => setModal(null)}
                    onSubmit={guardarProducto}
                    marcaFija={marcaActual}
                    existentes={productos}
                />
            )}
        </main>
    );
}
