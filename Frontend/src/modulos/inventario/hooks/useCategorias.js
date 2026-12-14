import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { GC_CONSULTAS_GUARDADAS } from "@/compartido/servicios/persistenciaConsultas";
import {
    obtenerCategorias,
    crearCategoria,
    actualizarCategoria,
    obtenerMarcas,
    crearMarca,
    actualizarMarca,
} from "@/modulos/inventario/servicios/categorias.servicio";

// ==========================
// ⚙️ HOOK PRINCIPAL CRUD
// ==========================
export default function useCategorias() {
    const queryClient = useQueryClient();

    // Devuelve la promesa para que mutateAsync espere a que las listas estén refrescadas:
    // así el registro recién creado ya existe en el selector cuando se selecciona.
    const refrescar = (...claves) =>
        Promise.all(claves.map((queryKey) => queryClient.invalidateQueries({ queryKey })));

    // === CATEGORÍAS ===
    const categoriasQuery = useQuery({
        queryKey: llaves.categorias.todas,
        queryFn: obtenerCategorias,
        staleTime: 1000 * 60 * 5,
        gcTime: GC_CONSULTAS_GUARDADAS,
    });

    const mutationCrearCategoria = useMutation({
        mutationFn: crearCategoria,
        onSuccess: () => refrescar(llaves.categorias.todas),
    });

    const mutationActualizarCategoria = useMutation({
        mutationFn: ({ id, data }) => actualizarCategoria(id, data),
        // El nombre de la categoría aparece anidado en marcas y productos
        onSuccess: () => refrescar(llaves.categorias.todas, llaves.marcas.todas, llaves.productos.todos),
    });

    // === MARCAS ===
    const marcasQuery = useQuery({
        queryKey: llaves.marcas.todas,
        queryFn: obtenerMarcas,
        staleTime: 1000 * 60 * 5,
        gcTime: GC_CONSULTAS_GUARDADAS,
    });

    const mutationCrearMarca = useMutation({
        mutationFn: crearMarca,
        onSuccess: () => refrescar(llaves.marcas.todas),
    });

    const mutationActualizarMarca = useMutation({
        mutationFn: ({ id, data }) => actualizarMarca(id, data),
        onSuccess: () => refrescar(llaves.marcas.todas, llaves.productos.todos),
    });

    return {
        // === Categorías ===
        categorias: categoriasQuery.data || [],
        isLoadingCategorias: categoriasQuery.isLoading,
        errorCategorias: categoriasQuery.error,
        crearCategoria: mutationCrearCategoria.mutateAsync,
        actualizarCategoria: mutationActualizarCategoria.mutateAsync,
        isCreandoCategoria: mutationCrearCategoria.isPending,
        isActualizandoCategoria: mutationActualizarCategoria.isPending,

        // === Marcas ===
        marcas: marcasQuery.data || [],
        isLoadingMarcas: marcasQuery.isLoading,
        errorMarcas: marcasQuery.error,
        crearMarca: mutationCrearMarca.mutateAsync,
        actualizarMarca: mutationActualizarMarca.mutateAsync,
        isCreandoMarca: mutationCrearMarca.isPending,
        isActualizandoMarca: mutationActualizarMarca.isPending,
    };
}
