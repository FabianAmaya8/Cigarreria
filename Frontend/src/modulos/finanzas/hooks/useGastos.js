import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { anularGasto, obtenerGastos, registrarGasto } from "@/modulos/finanzas/servicios/gastos.servicio";
import { fetchMetodosPago } from "@/modulos/pos/servicios/pos.servicio";

export function useGastos(filtros) {
    return useQuery({
        queryKey: llaves.finanzas.gastos(filtros),
        queryFn: () => obtenerGastos(filtros),
        placeholderData: keepPreviousData,
        staleTime: 1000 * 30,
    });
}

/** Métodos de pago activos (el de efectivo primero). */
export function useMetodosGasto() {
    return useQuery({
        queryKey: llaves.pos.metodosPago,
        queryFn: fetchMetodosPago,
        staleTime: 1000 * 60 * 10,
        select: (metodos) =>
            (metodos || []).filter((m) => m.activo !== false).sort((a, b) => Number(b.es_efectivo) - Number(a.es_efectivo)),
    });
}

/** Registrar y anular gastos. Cambian el saldo de Principal, el libro mayor y el turno en curso. */
export function useOperacionesGastos() {
    const queryClient = useQueryClient();
    const refrescar = () =>
        Promise.all(
            [llaves.finanzas.todo, llaves.cierreDia.todos].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        );

    const registrar = useMutation({ mutationFn: registrarGasto, onSuccess: refrescar });
    const anular = useMutation({ mutationFn: ({ id, motivo }) => anularGasto(id, motivo), onSuccess: refrescar });

    return { registrar: registrar.mutateAsync, anular: anular.mutateAsync };
}
