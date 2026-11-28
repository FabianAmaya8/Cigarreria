import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { requestJson } from "@/compartido/servicios/clienteApi";

// Convierte el objeto del formulario a FormData (imagen + datos), omitiendo nulos
function aFormData(data) {
    const formData = new FormData();
    Object.entries(data).forEach(([key, value]) => {
        if (value !== null && value !== undefined) formData.append(key, value);
    });
    return formData;
}

// ==========================
// Funciones API Productos
// ==========================
const fetchProductos = () =>
    requestJson("/api/productos/sin_filtro", {
        fallbackError: "Error al obtener los productos",
    });

const fetchProductoPorCodigo = (codigo) =>
    requestJson(`/api/productos/codigo/${codigo}`, {
        fallbackError: "Producto no encontrado",
    });

const crearProducto = (data) =>
    requestJson("/api/productos/", {
        method: "POST",
        body: aFormData(data),
        fallbackError: "Error al crear el producto",
    });

const actualizarProducto = (id, data) =>
    requestJson(`/api/productos/${id}`, {
        method: "PUT",
        body: aFormData(data),
        fallbackError: "Error al actualizar el producto",
    });

// ==========================
// Hook principal
// ==========================
export default function useProductos() {
    const queryClient = useQueryClient();

    const productosQuery = useQuery({
        queryKey: ["productos"],
        queryFn: fetchProductos,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 10,
    });

    const mutationCrear = useMutation({
        mutationFn: crearProducto,
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: ["productos"] }),
    });

    const mutationActualizar = useMutation({
        mutationFn: ({ id, data }) => actualizarProducto(id, data),
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: ["productos"] }),
    });

    const buscarProductoPorCodigo = async (codigo) => {
        try {
            return await fetchProductoPorCodigo(codigo);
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
