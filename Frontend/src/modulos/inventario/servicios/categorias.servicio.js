import { solicitarJson } from "@/compartido/servicios/clienteApi";

// ===== Categorías =====
export const obtenerCategorias = () =>
    solicitarJson("/api/productos/categorias", { mensajeError: "Error al obtener categorías" });

export const crearCategoria = (datos) =>
    solicitarJson("/api/productos/categorias", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error al crear la categoría",
    });

export const actualizarCategoria = (id, datos) =>
    solicitarJson(`/api/productos/categorias/${id}`, {
        metodo: "PUT",
        cuerpo: datos,
        mensajeError: "Error al actualizar la categoría",
    });

// ===== Marcas =====
export const obtenerMarcas = () =>
    solicitarJson("/api/productos/marcas", { mensajeError: "Error al obtener marcas" });

export const crearMarca = (datos) =>
    solicitarJson("/api/productos/marcas", {
        metodo: "POST",
        cuerpo: datos,
        mensajeError: "Error al crear la marca",
    });

export const actualizarMarca = (id, datos) =>
    solicitarJson(`/api/productos/marcas/${id}`, {
        metodo: "PUT",
        cuerpo: datos,
        mensajeError: "Error al actualizar la marca",
    });
