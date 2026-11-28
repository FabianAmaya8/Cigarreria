import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerDeudasUsuario } from "@/modulos/deudas/servicios/deudas.servicio";

export default function useDeudasUsuario(userId) {
    return useQuery({
        queryKey: llaves.deudas.usuario(userId),
        queryFn: () => obtenerDeudasUsuario(userId),
        enabled: !!userId,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 10,
    });
}
