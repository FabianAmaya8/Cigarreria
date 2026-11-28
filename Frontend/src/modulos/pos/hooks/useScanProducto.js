import { useMutation } from "@tanstack/react-query";
import { obtenerProductoPorCodigo } from "@/modulos/pos/servicios/pos.servicio";

export default function useScanProducto() {
    return useMutation({
        mutationFn: (codigo) => obtenerProductoPorCodigo(codigo),
    });
}
