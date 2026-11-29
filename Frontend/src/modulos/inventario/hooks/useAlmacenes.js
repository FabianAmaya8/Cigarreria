import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerAlmacenes } from "@/modulos/inventario/servicios/almacenes.servicio";

/** Almacenes del negocio (cambian muy poco: se guardan en caché 30 minutos). */
export default function useAlmacenes() {
    return useQuery({
        queryKey: llaves.almacenes.todos,
        queryFn: obtenerAlmacenes,
        staleTime: 1000 * 60 * 30,
    });
}
