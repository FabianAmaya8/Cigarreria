import { createBrowserRouter, Navigate, useParams } from "react-router-dom";

import LayoutPublico from "@/layouts/LayoutPublico";
import LayoutPrivado from "@/layouts/LayoutPrivado";

import PaginaCerrarSesion from "@/modulos/autenticacion/paginas/PaginaCerrarSesion";
import PaginaInicioSesion from "@/modulos/autenticacion/paginas/PaginaInicioSesion";
import PaginaRegistro from "@/modulos/autenticacion/paginas/PaginaRegistro";
import PaginaInicio from "@/modulos/inicio/paginas/PaginaInicio";
import PaginaNoEncontrada from "@/modulos/inicio/paginas/PaginaNoEncontrada";
import PaginaPerfil from "@/modulos/perfil/paginas/PaginaPerfil";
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
import PaginaPos from "@/modulos/pos/paginas/PaginaPos";
import PaginaCierreDia from "@/modulos/cierre-dia/paginas/PaginaCierreDia";
import PaginaBolsillos from "@/modulos/cierre-dia/paginas/PaginaBolsillos";
import PaginaProveedores from "@/modulos/proveedores/paginas/PaginaProveedores";
import PaginaTerceros from "@/modulos/proveedores/paginas/PaginaTerceros";
import PaginaCompras from "@/modulos/compras/paginas/PaginaCompras";
import PaginaUsuarios from "@/modulos/usuarios/paginas/PaginaUsuarios";

/*
 * Rutas viejas → canónicas (decisión D1).
 * React Router compara sin distinguir mayúsculas, así que rutas como /Catalogo, /POS o /Compras
 * ya coinciden con /catalogo, /pos y /compras; solo se redirigen las que cambian de forma.
 * El backend todavía devuelve /Administrador y /Estadisticas al iniciar sesión.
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
    "/CierreDia": "/cierre-dia",
    "/CierreDia/Bolsillos": "/cierre-dia/bolsillos",
    "/Administrador": "/usuarios",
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
            { path: "/inventario/marcas", element: <PaginaMarcas /> },
            { path: "/inventario/categorias", element: <PaginaCategorias /> },
            { path: "/inventario/almacenes", element: <PaginaAlmacenes /> },
            { path: "/cierre-dia", element: <PaginaCierreDia /> },
            { path: "/cierre-dia/bolsillos", element: <PaginaBolsillos /> },
            { path: "/pos", element: <PaginaPos /> },
            { path: "/proveedores", element: <PaginaProveedores /> },
            { path: "/proveedores/terceros", element: <PaginaTerceros /> },
            { path: "/compras", element: <PaginaCompras /> },
        ],
    },
    {
        element: <LayoutPrivado requiredRole={1} />,
        children: [
            { path: "/usuarios", element: <PaginaUsuarios /> },
        ],
    },
    { path: "/Detallesdeuda/:id", element: <RedireccionDetalleDeuda /> },
    ...Object.entries(REDIRECCIONES).map(([desde, hacia]) => ({
        path: desde,
        element: <Navigate to={hacia} replace />,
    })),
]);

export default router;
