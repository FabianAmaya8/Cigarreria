import { useMutation, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { abonarDeuda } from "@/modulos/deudas/servicios/deudas.servicio";

export default function useAbonarDeuda(idDeuda) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (datos) => abonarDeuda(idDeuda, datos),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: llaves.deudas.detalle(idDeuda) });
            queryClient.invalidateQueries({ queryKey: llaves.deudas.lista });
            queryClient.invalidateQueries({ queryKey: ["deudaUsuario"] });
        },
    });
}
