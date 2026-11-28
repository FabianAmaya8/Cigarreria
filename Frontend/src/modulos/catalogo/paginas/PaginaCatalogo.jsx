import stylesCatalogo from "@/modulos/catalogo/estilos/PaginaCatalogo.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { useCatalogoProductos } from "@/modulos/catalogo/hooks/useCatalogo";
import { useEffect, useMemo, useState } from "react";
import Filtro from "@/compartido/componentes/Filtro";
import { coincideCodigo } from "@/compartido/utilidades/presentaciones";
import Paginacion from "@/compartido/componentes/Paginacion";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";

export default function PaginaCatalogo() {
    const { user } = useSesion();
    const { data: ProductosNomales, isLoading, error } = useCatalogoProductos( user.rol );
    const [Productos, setProductos] = useState(ProductosNomales);

    const [categoria, setCategoria] = useState("");
    const [marca, setMarca] = useState("");
    const [busqueda, setBusqueda] = useState("");
    const [codigoBarras, setCodigoBarras] = useState("");

    const [estado, setEstado] = useState(false);

    // categorías únicas
    const categorias = useMemo(() => {
        if (!Productos) return [];
        const set = new Set(Productos.map((p) => p.marca.categoria.nombre));
        return Array.from(set);
    }, [Productos]);

    // marcas dinámicas según categoría
    const marcas = useMemo(() => {
        if (!Productos) return [];
        let filtradas = Productos;
        if (categoria) {
            filtradas = Productos.filter((p) => p.marca.categoria.nombre === categoria);
        }
        const set = new Set(filtradas.map((p) => p.marca.nombre));
        return Array.from(set);
    }, [Productos, categoria]);

    // productos filtrados
    const productosFiltrados = useMemo(() => {
        if (!Productos) return [];

        let filtrados = Productos.filter((p) => {
            const coincideCategoria = categoria ? p.marca.categoria.nombre === categoria : true;
            const coincideMarca = marca ? p.marca.nombre === marca : true;

            const termino = busqueda.toLowerCase();
            const coincideBusqueda =
                !termino ||
                p.nombre.toLowerCase().includes(termino) ||
                p.marca.nombre.toLowerCase().includes(termino) ||
                p.marca.categoria.nombre.toLowerCase().includes(termino);

            const coincideCodigo = codigoBarras
                ? coincideCodigo(p, codigoBarras)
                : true;

            return coincideCategoria && coincideMarca && coincideBusqueda && coincideCodigo;
        });

        if (codigoBarras) {
            filtrados.sort((a, b) => {
                const aExacto = coincideCodigo(a, codigoBarras, true);
                const bExacto = coincideCodigo(b, codigoBarras, true);
                return aExacto === bExacto ? 0 : aExacto ? -1 : 1;
            });
        }

        return filtrados;
    }, [Productos, categoria, marca, busqueda, codigoBarras, estado]);

    // 🧭 Estados para paginación
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);

    // 🧮 Productos paginados
    const productosPaginados = useMemo(() => {
        const start = page * rowsPerPage;
        const end = start + rowsPerPage;
        return productosFiltrados.slice(start, end);
    }, [productosFiltrados, page, rowsPerPage]);

    // 🔁 Manejo de cambio de página
    const handleChangePage = (newPage) => setPage(newPage);
    const handleChangeRowsPerPage = (e) => {
        setRowsPerPage(parseInt(e.target.value, 10));
        setPage(0);
    };

    const mensajeError =
        error?.response?.status === 403
            ? "No autorizado para ver este catálogo"
            : "Ocurrió un error al cargar los productos";

    useEffect(() => {
        setProductos(ProductosNomales)
    }, [ProductosNomales]);

    return (
        <main className={stylesCatalogo.container}>

            <h2>Catálogo</h2>

            {/* Filtros */}
            <Filtro
                busqueda={busqueda}
                setBusqueda={setBusqueda}
                codigoBarras={codigoBarras}
                setCodigoBarras={setCodigoBarras}
                categoria={categoria}
                setCategoria={setCategoria}
                marca={marca}
                setMarca={setMarca}
                categorias={categorias}
                marcas={marcas}
                mostrarBusqueda={true}
                mostrarCodigo={true}
                mostrarCategoria={true}
                mostrarMarca={true}
            >
                <FiltroActivo estado={estado} setEstado={setEstado} />

                <Paginacion
                    page={page}
                    rowsPerPage={rowsPerPage}
                    total={productosFiltrados.length}
                    handleChangePage={handleChangePage}
                    handleChangeRowsPerPage={handleChangeRowsPerPage}
                />
            </Filtro>

            {/* Listado productos */}
            <div className={stylesCatalogo.cartProducto}>
                {isLoading && <Cargando />}
                {error && <MensajeError msg={mensajeError} errorCode={error} />}
                {productosPaginados.map((p) => (
                    <CartProducto key={p.id_producto} Producto={p} />
                ))}
            </div>
        </main>
    );
}

export function CartProducto({ Producto }) {
    const { user } = useSesion();
    const {
        id_producto,
        codigo_barras,
        nombre,
        descripcion,
        imagen,
        precio_venta,
        marca,
        activo,
    } = Producto;

    return (
        <div key={id_producto} className={stylesCatalogo.cartProductoItem}>
            <div className={stylesCatalogo.ImagenProducto}>
                <ImagenPrevia
                    src={imagen}
                    alt={nombre}
                    fallback={<i className="bx bx-image"></i>}
                />
            </div>

            {!activo &&
                <p className={stylesCatalogo.ProductoInactivo}>
                    Producto inactivo
                </p>
            }

            <h3>{nombre}</h3>

            <div className={stylesCatalogo.InfoProducto}>
                <p>
                    <b>categoría</b> {marca.categoria.nombre}
                </p>
                <p>
                    <b>marca</b> {marca.nombre}
                </p>
            </div>

            <p>
                <b>descripción</b> {descripcion}
            </p>
            <p>
                <b>precio</b> {formatPrice(precio_venta)}
            </p>

            {user?.rol === 1 || user?.rol === 2 ? (
                <>
                    <p>
                        <b>código de barras</b> {codigo_barras}
                    </p>
                </>
            ) : null}
        </div>
    );
}

export function FiltroActivo({ estado, setEstado }) {
    const { user } = useSesion();

    return (
        <>
            {(user?.rol === 1 || user?.rol === 2) && (
                <label className={`${stylesCatalogo.switchLabel} ${stylesCatalogo.FiltroActivo}`}>
                    <span className={stylesCatalogo.switchText}>
                        {estado ? "Todos los Productos" : "Productos Acual"}
                    </span>
                    <input
                        type="checkbox"
                        name="activo"
                        checked={estado}
                        onChange={(e) => setEstado(e.target.checked)}
                    />
                    <span className={stylesCatalogo.switch}></span>
                </label>
            )}
        </>
    )
}

function formatPrice(price) {
    return `$ ${new Intl.NumberFormat("es-ES", { useGrouping: true }).format(price)}`;
}