import { useCatalogoProductos } from "@/modulos/catalogo/hooks/useCatalogo";
import { useClientes } from "@/modulos/usuarios/hooks/useUsuarios";

/**
 * Un ítem por presentación activa y vendible, con o sin código de barras
 * (decisión A10). El lector agrega por código; la lista, por id_presentacion.
 */
export function presentacionesVendibles(productosDetalle) {
    return (productosDetalle || [])
        .filter((producto) => producto.activo !== false)
        .flatMap((producto) =>
            (producto.presentaciones || [])
                .filter((pr) => pr.activo !== false && pr.permite_venta !== false)
                .map((pr) => ({
                    ...producto,
                    id_presentacion: pr.id_presentacion,
                    nombre_producto: producto.nombre,
                    nombre_presentacion: pr.nombre,
                    nombre: `${producto.nombre} · ${pr.nombre}`,
                    codigo_barras: pr.codigo_barras,
                    precio_venta: pr.precio_venta,
                    imagen: pr.imagen,
                    cantidad_base: pr.cantidad_base,
                    disponible: pr.disponible,
                }))
        );
}

/**
 * Productos del POS (Vitrinas). El POS necesita stock reciente: caché de 30 s
 * y se refresca al cerrar una mesa.
 */
export function useProductosPos() {
    const productosQuery = useCatalogoProductos(2, { staleTime: 1000 * 30 });
    const productosDetalle = productosQuery.data || [];

    return {
        productos: presentacionesVendibles(productosDetalle),
        productosDetalle,
        productosLoading: productosQuery.isLoading,
        productosError: productosQuery.isError,
    };
}

/**
 * Datos globales del POS (se cargan una sola vez).
 * - productos: presentaciones vendibles (ver `presentacionesVendibles`).
 * - productosDetalle: productos completos (presentaciones y existencias) para la consulta.
 * - usuarios: clientes activos para cerrar como deuda.
 */
export default function usePosGlobal() {
    const productos = useProductosPos();
    const clientesQuery = useClientes();

    return {
        ...productos,
        usuarios: clientesQuery.data || [],
    };
}
