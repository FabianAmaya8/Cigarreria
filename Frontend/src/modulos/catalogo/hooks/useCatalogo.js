import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerProductosCatalogo } from "@/modulos/catalogo/servicios/catalogo.servicio";

export function useCatalogoProductos(rol) {
    return useQuery({
        queryKey: llaves.catalogo.productos(rol),
        queryFn: () => obtenerProductosCatalogo(rol),
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 10,
    });
}
