import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { GC_CONSULTAS_GUARDADAS } from "@/compartido/servicios/persistenciaConsultas";
import {
    obtenerProductos,
    obtenerProductoPorCodigo,
    crearProducto,
    actualizarProducto,
} from "@/modulos/inventario/servicios/productos.servicio";

export default function useProductos() {
    const queryClient = useQueryClient();

    const productosQuery = useQuery({
        queryKey: llaves.productos.todos,
        queryFn: obtenerProductos,
        staleTime: 1000 * 60 * 5,
        gcTime: GC_CONSULTAS_GUARDADAS,
    });

    const mutationCrear = useMutation({
        mutationFn: crearProducto,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: llaves.productos.todos }),
    });

    const mutationActualizar = useMutation({
        mutationFn: ({ id, data }) => actualizarProducto(id, data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: llaves.productos.todos }),
    });

    const buscarProductoPorCodigo = async (codigo) => {
        try {
            return await obtenerProductoPorCodigo(codigo);
        } catch (e) {
            console.error(e);
            return null;
        }
    };

    return {
        productos: productosQuery.data || [],
        isLoadingProductos: productosQuery.isLoading,
        errorProductos: productosQuery.error,

        crearProducto: mutationCrear.mutateAsync,
        actualizarProducto: mutationActualizar.mutateAsync,
        buscarProductoPorCodigo,

        isCreando: mutationCrear.isPending,
        isActualizando: mutationActualizar.isPending,
    };
}
