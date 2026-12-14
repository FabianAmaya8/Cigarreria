import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerDeudas } from "@/modulos/deudas/servicios/deudas.servicio";
import { GC_CONSULTAS_GUARDADAS } from "@/compartido/servicios/persistenciaConsultas";

/** Deudas del personal. estado: "abiertas" (por defecto), "pagadas" o "todas". */
export default function useListaDeudas(estado = "abiertas") {
    return useQuery({
        queryKey: [...llaves.deudas.lista, estado],
        queryFn: () => obtenerDeudas(estado),
        staleTime: 1000 * 60 * 5,
        gcTime: GC_CONSULTAS_GUARDADAS,
    });
}
