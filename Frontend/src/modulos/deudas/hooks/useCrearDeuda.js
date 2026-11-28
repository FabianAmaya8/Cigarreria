import { useMutation } from "@tanstack/react-query";
import { crearDeuda } from "@/modulos/deudas/servicios/deudas.servicio";

export function useCrearDeuda() {
    return useMutation({
        mutationFn: crearDeuda,
    });
}
