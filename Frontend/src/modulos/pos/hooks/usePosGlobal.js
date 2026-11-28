import { useCatalogoProductos } from "@/modulos/catalogo/hooks/useCatalogo";
import { useUsuarios } from "@/modulos/usuarios/hooks/useUsuarios";

export default function usePosGlobal() {
    const rol = 2;

    const productosQuery = useCatalogoProductos(rol);

    const usuariosQuery = useUsuarios({
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        refetchOnMount: false,
    });

    // Cada presentación vendible es un ítem del POS (precio, código e
    // imagen están en la presentación, no en el producto).
    const productos = (productosQuery.data || []).flatMap((producto) =>
        (producto.presentaciones || [])
            .filter((pr) => pr.activo && pr.permite_venta && pr.codigo_barras)
            .map((pr) => ({
                ...producto,
                id_presentacion: pr.id_presentacion,
                nombre: `${producto.nombre} · ${pr.nombre}`,
                codigo_barras: pr.codigo_barras,
                precio_venta: pr.precio_venta,
                imagen: pr.imagen,
                cantidad_base: pr.cantidad_base,
            }))
    );

    return {
        productos,
        productosLoading: productosQuery.isLoading,
        productosError: productosQuery.isError,

        usuarios: usuariosQuery.data || [],
    };
}