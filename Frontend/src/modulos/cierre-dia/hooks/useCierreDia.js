import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { getTodayLocalISO } from "@/modulos/cierre-dia/utilidades/cierre-dia.utilidades";
import { invalidateCierreDiaRelatedQueries } from "@/modulos/cierre-dia/hooks/consultasCierreDia";
import { obtenerCierreDia, guardarCierreDia } from "@/modulos/cierre-dia/servicios/cierre-dia.servicio";

export default function useCierreDia() {
    const queryClient = useQueryClient();
    const hoy = getTodayLocalISO();

    const [desde, setDesde] = useState(hoy);
    const [hasta, setHasta] = useState(hoy);

    const cierreQuery = useQuery({
        queryKey: llaves.cierreDia.rango(desde, hasta),
        queryFn: () => obtenerCierreDia(desde, hasta),
        staleTime: 1000 * 60 * 2,
    });

    const guardarMutation = useMutation({
        mutationFn: guardarCierreDia,
        onSuccess: () => {
            invalidateCierreDiaRelatedQueries(queryClient);
        },
    });

    return {
        desde,
        hasta,
        setDesde,
        setHasta,
        cierreDia: cierreQuery.data || {
            cajas: [],
            ventas_por_producto: [],
            ventas_por_marca: [],
            ventas_por_categoria: [],
        },
        isLoading: cierreQuery.isLoading,
        error: cierreQuery.error,
        guardarCierreDia: guardarMutation.mutateAsync,
        isGuardando: guardarMutation.isPending,
        refetchCierreDia: cierreQuery.refetch,
    };
}
