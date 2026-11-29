import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import {
    actualizarPresentacion,
    actualizarProducto,
    crearPresentacion,
    obtenerProducto,
} from "@/modulos/inventario/servicios/productos.servicio";

/**
 * Un producto con sus presentaciones y existencias (`GET /api/productos/{id}`),
 * y las mutaciones del panel del producto.
 */
export default function useProducto(idProducto) {
    const queryClient = useQueryClient();

    const productoQuery = useQuery({
        queryKey: llaves.productos.detalle(idProducto),
        queryFn: () => obtenerProducto(idProducto),
        enabled: Boolean(idProducto),
        staleTime: 1000 * 30,
    });

    // El producto aparece en el listado, el catálogo, el POS y las compras.
    const refrescar = () =>
        Promise.all(
            [llaves.productos.todos, llaves.catalogo.todos, llaves.compras.productos].map((queryKey) =>
                queryClient.invalidateQueries({ queryKey }),
            ),
        );

    const mutacionProducto = useMutation({
        mutationFn: (datos) => actualizarProducto(idProducto, datos),
        onSuccess: refrescar,
    });

    const mutacionPresentacion = useMutation({
        mutationFn: ({ idPresentacion, datos }) =>
            idPresentacion
                ? actualizarPresentacion(idProducto, idPresentacion, datos)
                : crearPresentacion(idProducto, datos),
        onSuccess: refrescar,
    });

    return {
        producto: productoQuery.data,
        cargando: productoQuery.isLoading,
        error: productoQuery.error,
        actualizarProducto: mutacionProducto.mutateAsync,
        guardarPresentacion: mutacionPresentacion.mutateAsync,
    };
}
