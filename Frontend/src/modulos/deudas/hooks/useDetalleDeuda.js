import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerDetalleDeuda } from "@/modulos/deudas/servicios/deudas.servicio";

export default function useDetalleDeuda(idDeuda) {
    return useQuery({
        queryKey: llaves.deudas.detalle(idDeuda),
        queryFn: () => obtenerDetalleDeuda(idDeuda),
        enabled: !!idDeuda,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 10,
    });
}
