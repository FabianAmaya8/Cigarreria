import { useCatalogoProductos } from "@/modulos/catalogo/hooks/useCatalogo";
import { useClientes } from "@/modulos/usuarios/hooks/useUsuarios";

/**
 * Datos globales del POS (se cargan una sola vez).
 * - productos: un ítem por presentación activa y vendible, con o sin código de
 *   barras (decisión A10). El lector agrega por código; la lista, por id_presentacion.
 * - productosDetalle: productos completos (presentaciones y existencias) para la consulta.
 * - usuarios: clientes activos para cerrar como deuda.
 */
export default function usePosGlobal() {
    // El POS necesita stock reciente: caché de 30 s y se refresca al cerrar una mesa.
    const productosQuery = useCatalogoProductos(2, { staleTime: 1000 * 30 });
    const clientesQuery = useClientes();

    const productosDetalle = productosQuery.data || [];

    const productos = productosDetalle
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

    return {
        productos,
        productosDetalle,
        productosLoading: productosQuery.isLoading,
        productosError: productosQuery.isError,

        usuarios: clientesQuery.data || [],
    };
}
