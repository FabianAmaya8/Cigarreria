import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { fetchMesasAbiertas } from "@/modulos/pos/servicios/pos.servicio";

/**
 * Mesas abiertas en Redis (resumen: apodo, total, rondas, tiempos).
 * La vista de Mesas consulta más seguido para ver los pedidos de otros dispositivos.
 */
export default function useMesas({ refetchInterval = 300000 } = {}) {
    return useQuery({
        queryKey: llaves.pos.mesas,
        queryFn: fetchMesasAbiertas,
        refetchInterval,
    });
}
