import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerResumenConsumoPropio } from "@/modulos/administracion/servicios/consumoPropio.servicio";

/** Resumen de consumo propio por producto en un rango de días del negocio. */
export function useResumenConsumoPropio(filtros) {
    return useQuery({
        queryKey: llaves.movimientosInventario.resumenConsumo(filtros),
        queryFn: () => obtenerResumenConsumoPropio(filtros),
        placeholderData: keepPreviousData,
        staleTime: 1000 * 30,
    });
}
