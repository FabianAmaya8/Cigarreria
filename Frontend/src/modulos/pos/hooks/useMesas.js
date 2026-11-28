import { useQuery } from "@tanstack/react-query";
import { fetchMesasAbiertas } from "@/modulos/pos/servicios/pos.servicio";

export default function useMesas() {
    return useQuery({
        queryKey: ["mesas"],
        queryFn: fetchMesasAbiertas,
        refetchInterval: 300000,
    });
}
