import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { getTodayLocalISO } from "@/modulos/cierre-dia/utilidades/cierre-dia.utilidades";
import { invalidateCierreDiaRelatedQueries } from "@/modulos/cierre-dia/hooks/consultasCierreDia";
import {
    obtenerBolsillos,
    crearBolsillo,
    actualizarBolsillo,
    eliminarBolsillo,
    moverBolsillo,
    hacerPagoBolsillo,
    obtenerMovimientosBolsillos,
    obtenerTotalDisponible,
} from "@/modulos/cierre-dia/servicios/bolsillos.servicio";

export default function useBolsillos() {
    const queryClient = useQueryClient();
    const hoy = getTodayLocalISO();

    const bolsillosQuery = useQuery({
        queryKey: llaves.bolsillos.todos,
        queryFn: obtenerBolsillos,
        staleTime: 1000 * 60 * 5,
    });

    const totalQuery = useQuery({
        queryKey: llaves.bolsillos.total,
        queryFn: obtenerTotalDisponible,
        staleTime: 1000 * 60,
    });

    const movimientosQuery = useQuery({
        queryKey: llaves.bolsillos.movimientosDia(hoy),
        queryFn: () => obtenerMovimientosBolsillos(hoy, hoy),
        staleTime: 1000 * 60,
    });

    const crearMutation = useMutation({
        mutationFn: crearBolsillo,
        onSuccess: () => invalidateCierreDiaRelatedQueries(queryClient),
    });

    const actualizarMutation = useMutation({
        mutationFn: actualizarBolsillo,
        onSuccess: () => invalidateCierreDiaRelatedQueries(queryClient),
    });

    const eliminarMutation = useMutation({
        mutationFn: eliminarBolsillo,
        onSuccess: () => invalidateCierreDiaRelatedQueries(queryClient),
    });

    const moverMutation = useMutation({
        mutationFn: moverBolsillo,
        onSuccess: () => invalidateCierreDiaRelatedQueries(queryClient),
    });

    const pagoMutation = useMutation({
        mutationFn: hacerPagoBolsillo,
        onSuccess: () => invalidateCierreDiaRelatedQueries(queryClient),
    });

    const bolsillos = bolsillosQuery.data || [];
    const totalDisponible = Number(totalQuery.data?.total || 0);
    const totalAsignado = bolsillos.reduce((acc, bolsillo) => acc + Number(bolsillo.saldo_actual || 0), 0);
    const totalCierre = totalAsignado + totalDisponible;
    const porcentajeAsignado = totalCierre > 0 ? (totalAsignado / totalCierre) * 100 : 0;
    const porcentajeDisponible = totalCierre > 0 ? (totalDisponible / totalCierre) * 100 : 0;

    return {
        bolsillos,
        totalDisponible,
        totalAsignado,
        totalCierre,
        porcentajeAsignado,
        porcentajeDisponible,
        movimientos: movimientosQuery.data || [],
        isLoading: bolsillosQuery.isLoading || totalQuery.isLoading,
        isLoadingMovimientos: movimientosQuery.isLoading,
        error: bolsillosQuery.error || totalQuery.error || movimientosQuery.error,
        crearBolsillo: crearMutation.mutateAsync,
        actualizarBolsillo: actualizarMutation.mutateAsync,
        eliminarBolsillo: eliminarMutation.mutateAsync,
        moverBolsillo: moverMutation.mutateAsync,
        hacerPago: pagoMutation.mutateAsync,
        isCreando: crearMutation.isPending,
        isActualizando: actualizarMutation.isPending,
        isEliminando: eliminarMutation.isPending,
        isMoviendo: moverMutation.isPending,
        isPagando: pagoMutation.isPending,
        refetchBolsillos: bolsillosQuery.refetch,
        refetchMovimientos: movimientosQuery.refetch,
    };
}
