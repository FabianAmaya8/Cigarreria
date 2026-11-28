import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { requestJson } from "@/compartido/servicios/clienteApi";

// ==========================
// 📁 FUNCIONES API CATEGORÍAS
// ==========================
const fetchCategorias = () =>
    requestJson("/api/productos/categorias", {
        fallbackError: "Error al obtener categorías",
    });

const crearCategoria = (data) =>
    requestJson("/api/productos/categorias", {
        method: "POST",
        body: data,
        fallbackError: "Error al crear la categoría",
    });

const actualizarCategoria = (id, data) =>
    requestJson(`/api/productos/categorias/${id}`, {
        method: "PUT",
        body: data,
        fallbackError: "Error al actualizar la categoría",
    });

// ==========================
// 🏷️ FUNCIONES API MARCAS
// ==========================
const fetchMarcas = () =>
    requestJson("/api/productos/marcas", {
        fallbackError: "Error al obtener marcas",
    });

const crearMarca = (data) =>
    requestJson("/api/productos/marcas", {
        method: "POST",
        body: data,
        fallbackError: "Error al crear la marca",
    });

const actualizarMarca = (id, data) =>
    requestJson(`/api/productos/marcas/${id}`, {
        method: "PUT",
        body: data,
        fallbackError: "Error al actualizar la marca",
    });

// ==========================
// ⚙️ HOOK PRINCIPAL CRUD
// ==========================
export default function useCategorias() {
    const queryClient = useQueryClient();

    // Devuelve la promesa para que mutateAsync espere a que las listas estén refrescadas:
    // así el registro recién creado ya existe en el selector cuando se selecciona.
    const refrescar = (...claves) =>
        Promise.all(
            claves.map((clave) =>
                queryClient.invalidateQueries({ queryKey: [clave] }),
            ),
        );

    // === CATEGORÍAS ===
    const categoriasQuery = useQuery({
        queryKey: ["categorias"],
        queryFn: fetchCategorias,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 10,
    });

    const mutationCrearCategoria = useMutation({
        mutationFn: crearCategoria,
        onSuccess: () => refrescar("categorias"),
    });

    const mutationActualizarCategoria = useMutation({
        mutationFn: ({ id, data }) => actualizarCategoria(id, data),
        // El nombre de la categoría aparece anidado en marcas y productos
        onSuccess: () => refrescar("categorias", "marcas", "productos"),
    });

    // === MARCAS ===
    const marcasQuery = useQuery({
        queryKey: ["marcas"],
        queryFn: fetchMarcas,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 10,
    });

    const mutationCrearMarca = useMutation({
        mutationFn: crearMarca,
        onSuccess: () => refrescar("marcas"),
    });

    const mutationActualizarMarca = useMutation({
        mutationFn: ({ id, data }) => actualizarMarca(id, data),
        onSuccess: () => refrescar("marcas", "productos"),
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
