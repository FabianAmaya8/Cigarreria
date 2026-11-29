import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerMovimientos } from "@/modulos/inventario/servicios/movimientos.servicio";

/** Movimientos de inventario paginados en el servidor. */
export default function useMovimientos(filtros) {
    return useQuery({
        queryKey: llaves.movimientosInventario.lista(filtros),
        queryFn: () => obtenerMovimientos(filtros),
        placeholderData: keepPreviousData,
        staleTime: 1000 * 30,
    });
}
