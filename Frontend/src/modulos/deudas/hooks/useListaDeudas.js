import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerDeudas } from "@/modulos/deudas/servicios/deudas.servicio";

export default function useListaDeudas() {
    return useQuery({
        queryKey: llaves.deudas.lista,
        queryFn: obtenerDeudas,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 10,
    });
}
