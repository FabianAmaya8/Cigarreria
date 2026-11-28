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

    return {
        productos: productosQuery.data || [],
        productosLoading: productosQuery.isLoading,
        productosError: productosQuery.isError,

        usuarios: usuariosQuery.data || [],
    };
}