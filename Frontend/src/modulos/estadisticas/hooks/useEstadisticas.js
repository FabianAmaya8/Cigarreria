import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerEstadistica } from "@/modulos/estadisticas/servicios/estadisticas.servicio";

export function useEstadisticas(limit = 3) {
    const masVendidosQuery = useQuery({
        queryKey: llaves.estadisticas.tipo("mas_vendidos", limit),
        queryFn: () => obtenerEstadistica("mas_vendidos", limit),
        staleTime: 1000 * 60 * 5,
    });

    const menosVendidosQuery = useQuery({
        queryKey: llaves.estadisticas.tipo("menos_vendidos", limit),
        queryFn: () => obtenerEstadistica("menos_vendidos", limit),
        staleTime: 1000 * 60 * 5,
    });

    const masIngresosQuery = useQuery({
        queryKey: llaves.estadisticas.tipo("mas_ingresos", limit),
        queryFn: () => obtenerEstadistica("mas_ingresos", limit),
        staleTime: 1000 * 60 * 5,
    });

    const menosStockQuery = useQuery({
        queryKey: llaves.estadisticas.tipo("menos_stock", limit),
        queryFn: () => obtenerEstadistica("menos_stock", limit),
        staleTime: 1000 * 60 * 5,
    });

    return {
        masVendidos: masVendidosQuery.data ?? [],
        menosVendidos: menosVendidosQuery.data ?? [],
        masIngresos: masIngresosQuery.data ?? [],
        menosStock: menosStockQuery.data ?? [],
        loading: {
            masVendidos: masVendidosQuery.isLoading,
            menosVendidos: menosVendidosQuery.isLoading,
            masIngresos: masIngresosQuery.isLoading,
            menosStock: menosStockQuery.isLoading,
        },
        error: {
            masVendidos: masVendidosQuery.error?.message ?? null,
            menosVendidos: menosVendidosQuery.error?.message ?? null,
            masIngresos: masIngresosQuery.error?.message ?? null,
            menosStock: menosStockQuery.error?.message ?? null,
        },
    };
}
