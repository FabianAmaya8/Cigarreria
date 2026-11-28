import { llaves } from "@/compartido/servicios/llavesConsulta";

export function invalidateCierreDiaRelatedQueries(queryClient) {
    queryClient.invalidateQueries({ queryKey: llaves.cierreDia.todos });
    queryClient.invalidateQueries({ queryKey: llaves.bolsillos.todos });
    queryClient.invalidateQueries({ queryKey: llaves.bolsillos.total });
    queryClient.invalidateQueries({ queryKey: llaves.bolsillos.movimientos });
}
