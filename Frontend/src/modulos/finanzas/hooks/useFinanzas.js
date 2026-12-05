import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import {
    enviarCajaABolsillos,
    obtenerCajas,
    obtenerCierre,
    obtenerCierres,
    obtenerMovimientosLibro,
    reconstruirDisponible,
    registrarAjusteCaja,
    revertirMovimiento,
} from "@/modulos/finanzas/servicios/cajas.servicio";

export function useCajas() {
    return useQuery({ queryKey: llaves.finanzas.cajas, queryFn: obtenerCajas, staleTime: 1000 * 30 });
}

export function useMovimientosLibro(filtros, opciones = {}) {
    return useQuery({
        queryKey: llaves.finanzas.libro(filtros),
        queryFn: () => obtenerMovimientosLibro(filtros),
        placeholderData: keepPreviousData,
        staleTime: 1000 * 30,
        ...opciones,
    });
}

export function useCierres(filtros) {
    return useQuery({
        queryKey: llaves.finanzas.cierres(filtros),
        queryFn: () => obtenerCierres(filtros),
        placeholderData: keepPreviousData,
    });
}

export function useCierre(idCierre) {
    return useQuery({
        queryKey: llaves.finanzas.cierre(idCierre),
        queryFn: () => obtenerCierre(idCierre),
        enabled: Boolean(idCierre),
    });
}

/** Ajustes, reversiones y recálculo (administrador) y envío de Chance/Recargas a bolsillos (personal). */
export function useOperacionesFinanzas() {
    const queryClient = useQueryClient();
    // Afectan saldos de cajas, libro mayor, terceros y el resumen del turno.
    const refrescar = () =>
        Promise.all(
            [llaves.finanzas.todo, ["terceros"], llaves.cierreDia.todos, llaves.bolsillos.total, llaves.bolsillos.todos].map((queryKey) =>
                queryClient.invalidateQueries({ queryKey }),
            ),
        );

    const ajustar = useMutation({ mutationFn: registrarAjusteCaja, onSuccess: refrescar });
    const revertir = useMutation({ mutationFn: ({ id, motivo }) => revertirMovimiento(id, motivo), onSuccess: refrescar });
    const reconstruir = useMutation({ mutationFn: reconstruirDisponible, onSuccess: refrescar });
    const enviar = useMutation({ mutationFn: enviarCajaABolsillos, onSuccess: refrescar });

    return {
        ajustar: ajustar.mutateAsync,
        revertir: revertir.mutateAsync,
        reconstruir: reconstruir.mutateAsync,
        reconstruyendo: reconstruir.isPending,
        enviarBolsillos: enviar.mutateAsync,
    };
}
