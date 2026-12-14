import { llaves } from "@/compartido/servicios/llavesConsulta";

/**
 * Qué consultas de React Query se actualizan cuando cambia un dominio del backend
 * (PLAN_OFFLINE.md, fase A4). Los dominios y sus tablas están en
 * `Backend/app/core/sincronizacion.py` (DOMINIOS_POR_TABLA).
 *
 * Cada entrada es una lista de prefijos de llave: invalidar un prefijo marca como desactualizadas
 * todas las consultas que empiezan por él y vuelve a pedir solo las que están en pantalla.
 * Si un dominio no está aquí (uno nuevo del backend), se actualiza todo por seguridad.
 */
export const PREFIJOS_POR_DOMINIO = {
    productos: [
        llaves.productos.todos,
        llaves.catalogo.todos,
        llaves.categorias.todas,
        llaves.marcas.todas,
        llaves.compras.productos,
        ["compras-alertas"],
        ["proveedor-productos"],
        llaves.estadisticas.todas,
    ],
    inventario: [
        llaves.inventario.todo,
        // El listado de productos y el catálogo muestran existencias.
        llaves.productos.todos,
        llaves.catalogo.todos,
        llaves.movimientosInventario.todos,
        llaves.compras.productos,
        ["compras-alertas"],
        llaves.estadisticas.todas,
    ],
    almacenes: [llaves.almacenes.todos, llaves.inventario.todo],
    ventas: [
        llaves.ventas.todas,
        llaves.cierreDia.todos,
        llaves.estadisticas.todas,
    ],
    deudas: [
        llaves.deudas.lista,
        ["deudaUsuario"],
        ["detallesDeuda"],
        llaves.usuarios.clientes,
    ],
    finanzas: [
        llaves.finanzas.todo,
        llaves.cierreDia.todos,
        llaves.compras.cajas,
        llaves.compras.libroMayor,
        llaves.compras.compensacionesPendientes,
        llaves.compras.pendientesPago,
        ["terceros"],
        llaves.estadisticas.todas,
    ],
    bolsillos: [
        llaves.bolsillos.todos,
        llaves.bolsillos.total,
        llaves.bolsillos.movimientos,
        llaves.compras.bolsillos,
        llaves.compras.compensacionesPendientes,
    ],
    compras: [
        llaves.compras.todas,
        ["compra"],
        llaves.compras.pendientesPago,
        ["compras-historial-precios"],
        ["compras-alertas"],
        llaves.compras.libroMayor,
        llaves.compras.compensacionesPendientes,
        ["proveedor-compras"],
        ["proveedor-historial-precios"],
        llaves.estadisticas.todas,
    ],
    proveedores: [
        llaves.proveedores.todos,
        ["proveedor"],
        llaves.proveedores.yo,
        ["proveedor-productos"],
        ["proveedor-compras"],
        ["proveedor-historial-precios"],
        ["terceros"],
    ],
    metodos_pago: [llaves.pos.metodosPago],
    usuarios: [llaves.usuarios.todos, llaves.perfil.todos, llaves.perfil.imagenes],
    // Mesas abiertas del POS (Redis). La mesa abierta en pantalla también se actualiza.
    pos: [llaves.pos.mesas, ["mesa"]],
};

/** Prefijos únicos a invalidar para unos dominios; null significa «todo». */
export function prefijosDeDominios(dominios) {
    const vistos = new Map();
    for (const dominio of dominios) {
        const prefijos = PREFIJOS_POR_DOMINIO[dominio];
        if (!prefijos) return null; // «general» o un dominio desconocido
        for (const prefijo of prefijos) vistos.set(JSON.stringify(prefijo), prefijo);
    }
    return [...vistos.values()];
}
