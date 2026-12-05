/**
 * Llaves de React Query de toda la app.
 * Las llaves "raíz" (sin parámetros) sirven para invalidar por prefijo:
 * invalidar `llaves.compras.todas` refresca también `llaves.compras.lista(filtros)`.
 */
export const llaves = {
    usuarios: {
        todos: ["usuarios"],
        // Prefijo de `todos`: invalidar usuarios refresca también los clientes.
        clientes: ["usuarios", "clientes"],
        detalle: (idUsuario) => ["usuarios", "detalle", idUsuario],
    },
    finanzas: {
        todo: ["finanzas"],
        cajas: ["finanzas", "cajas"],
        libro: (filtros) => ["finanzas", "libro", filtros],
        cierres: (filtros) => ["finanzas", "cierres", filtros],
        cierre: (idCierre) => ["finanzas", "cierre", idCierre],
        gastos: (filtros) => ["finanzas", "gastos", filtros],
    },
    ventas: {
        todas: ["ventas"],
        lista: (filtros) => ["ventas", filtros],
        detalle: (idVenta) => ["ventas", "detalle", idVenta],
    },
    perfil: {
        todos: ["perfilUsuario"],
        detalle: (idUsuario) => ["perfilUsuario", idUsuario],
        imagenes: ["imagen"],
        imagen: (idUsuario) => ["imagen", idUsuario],
    },
    catalogo: {
        todos: ["catalogoProductos"],
        productos: (rol) => ["catalogoProductos", rol],
    },
    inventario: {
        todo: ["inventario"],
    },
    almacenes: {
        todos: ["almacenes"],
    },
    productos: {
        todos: ["productos"],
        // Prefijo de `todos`: invalidar la lista refresca también el detalle.
        detalle: (idProducto) => ["productos", "detalle", idProducto],
    },
    movimientosInventario: {
        todos: ["movimientos-inventario"],
        lista: (filtros) => ["movimientos-inventario", filtros],
        // Bajo el mismo prefijo: registrar un consumo refresca también el resumen.
        resumenConsumo: (filtros) => ["movimientos-inventario", "resumen-consumo", filtros],
    },
    categorias: {
        todas: ["categorias"],
    },
    marcas: {
        todas: ["marcas"],
    },
    pos: {
        mesas: ["mesas"],
        mesa: (idMesa) => ["mesa", idMesa],
        metodosPago: ["metodos-pago"],
    },
    cierreDia: {
        todos: ["cierre-dia"],
        rango: (desde, hasta) => ["cierre-dia", desde, hasta],
    },
    bolsillos: {
        todos: ["bolsillos"],
        total: ["bolsillos-total"],
        movimientos: ["bolsillos-movimientos"],
        movimientosDia: (fecha) => ["bolsillos-movimientos", fecha],
    },
    deudas: {
        lista: ["ListaDeudas"],
        usuario: (idUsuario) => ["deudaUsuario", idUsuario],
        detalle: (idDeuda) => ["detallesDeuda", idDeuda],
    },
    estadisticas: {
        todas: ["estadisticas"],
        tipo: (tipo, limite) => ["estadisticas", tipo, limite],
    },
    compras: {
        todas: ["compras"],
        lista: (filtros) => ["compras", filtros],
        detalle: (idCompra) => ["compra", idCompra],
        productos: ["compras-productos"],
        bolsillos: ["compras-bolsillos"],
        cajas: ["compras-cajas"],
        pendientesPago: ["compras-pendientes-pago"],
        historialPrecios: (filtros) => ["compras-historial-precios", filtros],
        compensacionesPendientes: ["compras-compensaciones-pendientes"],
        libroMayor: ["compras-libro-mayor"],
        libroMayorFiltrado: (filtros) => ["compras-libro-mayor", filtros],
        alertas: (idCompra) => ["compras-alertas", idCompra],
    },
    proveedores: {
        todos: ["proveedores"],
        lista: (filtros) => ["proveedores", filtros],
        detalle: (idProveedor) => ["proveedor", idProveedor],
        yo: ["proveedor-yo"],
        productos: (idProveedor) => ["proveedor-productos", idProveedor],
        compras: (idProveedor) => ["proveedor-compras", idProveedor],
        historialPrecios: (idProveedor) => ["proveedor-historial-precios", idProveedor],
    },
};
