import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerDeudasUsuario } from "@/modulos/deudas/servicios/deudas.servicio";
import { GC_CONSULTAS_GUARDADAS } from "@/compartido/servicios/persistenciaConsultas";

export default function useDeudasUsuario(userId, estado = "abiertas") {
    return useQuery({
        queryKey: [...llaves.deudas.usuario(userId), estado],
        queryFn: () => obtenerDeudasUsuario(userId, estado),
        enabled: !!userId,
        staleTime: 1000 * 60 * 5,
        gcTime: GC_CONSULTAS_GUARDADAS,
    });
}
