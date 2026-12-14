import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerProductosCatalogo } from "@/modulos/catalogo/servicios/catalogo.servicio";
import { GC_CONSULTAS_GUARDADAS } from "@/compartido/servicios/persistenciaConsultas";

/** `opciones` permite ajustar la caché (p. ej. el POS usa datos más frescos). */
export function useCatalogoProductos(rol, opciones = {}) {
    return useQuery({
        queryKey: llaves.catalogo.productos(rol),
        queryFn: () => obtenerProductosCatalogo(rol),
        staleTime: 1000 * 60 * 5,
        gcTime: GC_CONSULTAS_GUARDADAS,
        ...opciones,
    });
}
