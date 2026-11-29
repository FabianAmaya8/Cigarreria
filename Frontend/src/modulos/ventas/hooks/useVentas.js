import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerVenta, obtenerVentas } from "@/modulos/ventas/servicios/ventas.servicio";

/** Ventas paginadas en el servidor. */
export function useVentas(filtros) {
    return useQuery({
        queryKey: llaves.ventas.lista(filtros),
        queryFn: () => obtenerVentas(filtros),
        placeholderData: keepPreviousData,
        staleTime: 1000 * 30,
    });
}

/** Detalle de una venta. */
export function useVenta(idVenta) {
    return useQuery({
        queryKey: llaves.ventas.detalle(idVenta),
        queryFn: () => obtenerVenta(idVenta),
        enabled: Boolean(idVenta),
        staleTime: 1000 * 60,
    });
}
