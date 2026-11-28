import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import {
    obtenerInventario,
    obtenerStockProducto as obtenerStockProductoApi,
    crearInventario,
    actualizarStock,
    transferirStock,
} from "@/modulos/inventario/servicios/inventario.servicio";

export default function useInventario() {
    const queryClient = useQueryClient();

    // El stock también aparece en productos, catálogo y compras (`stock_actual`)
    const refrescarStock = () =>
        Promise.all(
            [llaves.inventario.todo, llaves.productos.todos, llaves.catalogo.todos, llaves.compras.productos].map(
                (queryKey) => queryClient.invalidateQueries({ queryKey }),
            ),
        );

    const inventarioQuery = useQuery({
        queryKey: llaves.inventario.todo,
        queryFn: obtenerInventario,
        staleTime: 1000 * 60 * 5,
    });

    const obtenerStockProducto = async (idProducto) => {
        try {
            return await obtenerStockProductoApi(idProducto);
        } catch (err) {
            console.error(err);
            return null;
        }
    };

    const mutationCrear = useMutation({
        mutationFn: crearInventario,
        onSuccess: refrescarStock,
    });

    const mutationActualizar = useMutation({
        mutationFn: actualizarStock,
        onSuccess: refrescarStock,
    });

    const mutationTransferir = useMutation({
        mutationFn: transferirStock,
        onSuccess: refrescarStock,
    });

    return {
        inventario: inventarioQuery.data || [],
        isLoadingInventario: inventarioQuery.isLoading,
        errorInventario: inventarioQuery.error,

        crearInventario: mutationCrear.mutateAsync,
        actualizarStock: mutationActualizar.mutateAsync,
        transferirStock: mutationTransferir.mutateAsync,
        obtenerStockProducto,

        isCreando: mutationCrear.isPending,
        isActualizando: mutationActualizar.isPending,
        isTransfiriendo: mutationTransferir.isPending,
    };
}
