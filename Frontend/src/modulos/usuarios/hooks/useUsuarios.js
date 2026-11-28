import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerUsuarios } from "@/modulos/usuarios/servicios/usuarios.servicio";

export function useUsuarios() {
    return useQuery({
        queryKey: llaves.usuarios.todos,
        queryFn: obtenerUsuarios,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 10,
    });
}
