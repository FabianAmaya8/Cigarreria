import { createBrowserRouter, Navigate, useParams } from "react-router-dom";

import LayoutPublico from "@/layouts/LayoutPublico";
import LayoutPrivado from "@/layouts/LayoutPrivado";

import PaginaCerrarSesion from "@/modulos/autenticacion/paginas/PaginaCerrarSesion";
import PaginaInicioSesion from "@/modulos/autenticacion/paginas/PaginaInicioSesion";
import PaginaRegistro from "@/modulos/autenticacion/paginas/PaginaRegistro";
import PaginaInicio from "@/modulos/inicio/paginas/PaginaInicio";
import PaginaNoEncontrada from "@/modulos/inicio/paginas/PaginaNoEncontrada";
import PaginaPerfil from "@/modulos/perfil/paginas/PaginaPerfil";
import PaginaPendientes from "@/modulos/sincronizacion/paginas/PaginaPendientes";
import PaginaCatalogo from "@/modulos/catalogo/paginas/PaginaCatalogo";
import PaginaDeudas from "@/modulos/deudas/paginas/PaginaDeudas";
import PaginaListaDeudas from "@/modulos/deudas/paginas/PaginaListaDeudas";
import PaginaDetalleDeuda from "@/modulos/deudas/paginas/PaginaDetalleDeuda";
import PaginaEstadisticas from "@/modulos/estadisticas/paginas/PaginaEstadisticas";
import PaginaInventario from "@/modulos/inventario/paginas/PaginaInventario";
import PaginaCrearProducto from "@/modulos/inventario/paginas/PaginaCrearProducto";
import PaginaProductos from "@/modulos/inventario/paginas/PaginaProductos";
import PaginaMarcas from "@/modulos/inventario/paginas/PaginaMarcas";
import PaginaCategorias from "@/modulos/inventario/paginas/PaginaCategorias";
import PaginaAlmacenes from "@/modulos/inventario/paginas/PaginaAlmacenes";
import PaginaProductoDetalle from "@/modulos/inventario/paginas/PaginaProductoDetalle";
import PaginaStockProducto from "@/modulos/inventario/paginas/PaginaStockProducto";
import PaginaMovimientos from "@/modulos/inventario/paginas/PaginaMovimientos";
import PaginaPos from "@/modulos/pos/paginas/PaginaPos";
import PaginaMesas from "@/modulos/pos/paginas/PaginaMesas";
import PaginaCierreDia from "@/modulos/cierre-dia/paginas/PaginaCierreDia";
import PaginaBolsillos from "@/modulos/cierre-dia/paginas/PaginaBolsillos";
import PaginaProveedores from "@/modulos/proveedores/paginas/PaginaProveedores";
import PaginaTerceros from "@/modulos/proveedores/paginas/PaginaTerceros";
import PaginaCompras from "@/modulos/compras/paginas/PaginaCompras";
import PaginaUsuarios from "@/modulos/usuarios/paginas/PaginaUsuarios";
import PaginaUsuarioDetalle from "@/modulos/usuarios/paginas/PaginaUsuarioDetalle";
import PaginaFinanzas from "@/modulos/finanzas/paginas/PaginaFinanzas";
import PaginaCajas from "@/modulos/finanzas/paginas/PaginaCajas";
import PaginaCierres from "@/modulos/finanzas/paginas/PaginaCierres";
import PaginaDetalleCierre from "@/modulos/finanzas/paginas/PaginaDetalleCierre";
import PaginaLibroMayor from "@/modulos/finanzas/paginas/PaginaLibroMayor";
import PaginaGastos from "@/modulos/finanzas/paginas/PaginaGastos";
import PaginaVentas from "@/modulos/ventas/paginas/PaginaVentas";
import PaginaAdministracion from "@/modulos/administracion/paginas/PaginaAdministracion";
import PaginaConsumoPropio from "@/modulos/administracion/paginas/PaginaConsumoPropio";

/*
 * Rutas viejas → canónicas (decisión D1).
 * React Router compara sin distinguir mayúsculas, así que rutas como /Catalogo, /POS o /Compras
 * ya coinciden con /catalogo, /pos y /compras; solo se redirigen las que cambian de forma.
 * /Administrador y /Estadisticas se conservan por enlaces guardados; el login ya
 * devuelve /admin (administrador) y /estadisticas (vendedor).
 */
const REDIRECCIONES = {
    "/Register": "/registro",
    "/logout": "/cerrar-sesion",
    "/Personal": "/perfil",
    "/ListaDeudas": "/deudas/lista",
    "/EditarDeuda": "/deudas/lista",
    "/CrearDeuda": "/pos",
    "/GestionInventario": "/inventario",
    "/Gestion/CrearProducto": "/inventario/crear-producto",
    "/Gestion/Productos": "/inventario/productos",
    "/Gestion/Marcas": "/inventario/marcas",
    "/Gestion/Categorias": "/inventario/categorias",
    "/Gestion/Almacenes": "/inventario/almacenes",
    "/CierreDia": "/finanzas/cierre-dia",
    "/CierreDia/Bolsillos": "/finanzas/bolsillos",
    // Las pantallas de dinero viven bajo /finanzas (decisión D1).
    "/cierre-dia": "/finanzas/cierre-dia",
    "/cierre-dia/bolsillos": "/finanzas/bolsillos",
    "/proveedores/terceros": "/finanzas/terceros",
    "/Administrador": "/admin",
};

function RedireccionDetalleDeuda() {
    const { id } = useParams();
    return <Navigate to={`/deudas/${id}`} replace />;
}

const router = createBrowserRouter([
    {
        element: <LayoutPublico />,
        children: [
            { path: "/", element: <PaginaInicio /> },
            { path: "*", element: <PaginaNoEncontrada /> },
            { path: "/cerrar-sesion", element: <PaginaCerrarSesion /> },
            { path: "/login", element: <PaginaInicioSesion /> },
            { path: "/registro", element: <PaginaRegistro /> },
        ],
    },
    {
        element: <LayoutPrivado requiredRole={3} />,
        children: [
            { path: "/deudas", element: <PaginaDeudas /> },
            { path: "/deudas/:id", element: <PaginaDetalleDeuda /> },
            { path: "/catalogo", element: <PaginaCatalogo /> },
            { path: "/perfil", element: <PaginaPerfil /> },
        ],
    },
    {
        element: <LayoutPrivado requiredRole={2} />,
        children: [
            { path: "/estadisticas", element: <PaginaEstadisticas /> },
            { path: "/deudas/lista", element: <PaginaListaDeudas /> },
            { path: "/deudas/crear", element: <Navigate to="/pos" replace /> },
            { path: "/inventario", element: <PaginaInventario /> },
            { path: "/inventario/crear-producto", element: <PaginaCrearProducto /> },
            { path: "/inventario/productos", element: <PaginaProductos /> },
            { path: "/inventario/productos/:idProducto", element: <PaginaProductoDetalle /> },
            { path: "/inventario/marcas", element: <PaginaMarcas /> },
            { path: "/inventario/categorias", element: <PaginaCategorias /> },
            { path: "/inventario/almacenes", element: <PaginaAlmacenes /> },
            { path: "/inventario/almacenes/:idProducto", element: <PaginaStockProducto /> },
            { path: "/inventario/movimientos", element: <PaginaMovimientos /> },
            { path: "/finanzas", element: <PaginaFinanzas /> },
            { path: "/finanzas/cajas", element: <PaginaCajas /> },
            { path: "/finanzas/cierres", element: <PaginaCierres /> },
            { path: "/finanzas/cierres/:idCierre", element: <PaginaDetalleCierre /> },
            { path: "/finanzas/libro-mayor", element: <PaginaLibroMayor /> },
            { path: "/finanzas/gastos", element: <PaginaGastos /> },
            { path: "/finanzas/cierre-dia", element: <PaginaCierreDia /> },
            { path: "/finanzas/bolsillos", element: <PaginaBolsillos /> },
            { path: "/finanzas/terceros", element: <PaginaTerceros /> },
            { path: "/pos", element: <PaginaPos /> },
            { path: "/mesas", element: <PaginaMesas /> },
            { path: "/ventas", element: <PaginaVentas /> },
            // El vendedor gestiona clientes; el administrador, a todos (decisión E1).
            { path: "/usuarios", element: <PaginaUsuarios /> },
            { path: "/usuarios/:idUsuario", element: <PaginaUsuarioDetalle /> },
            { path: "/proveedores", element: <PaginaProveedores /> },
            { path: "/compras", element: <PaginaCompras /> },
            // Operaciones hechas sin conexión (PLAN_OFFLINE.md, B2).
            { path: "/pendientes", element: <PaginaPendientes /> },
        ],
    },
    {
        // Panel del administrador: usuarios (ruta compartida con el vendedor) y consumo propio.
        element: <LayoutPrivado requiredRole={1} />,
        children: [
            { path: "/admin", element: <PaginaAdministracion /> },
            { path: "/admin/consumo-propio", element: <PaginaConsumoPropio /> },
        ],
    },
    { path: "/Detallesdeuda/:id", element: <RedireccionDetalleDeuda /> },
    ...Object.entries(REDIRECCIONES).map(([desde, hacia]) => ({
        path: desde,
        element: <Navigate to={hacia} replace />,
    })),
]);

export default router;
