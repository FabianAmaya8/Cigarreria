import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { fetchMesasAbiertas } from "@/modulos/pos/servicios/pos.servicio";

export default function useMesas() {
    return useQuery({
        queryKey: llaves.pos.mesas,
        queryFn: fetchMesasAbiertas,
        refetchInterval: 300000,
    });
}
