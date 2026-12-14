import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { GC_CONSULTAS_GUARDADAS } from "@/compartido/servicios/persistenciaConsultas";
import {
    obtenerPerfil,
    actualizarDatosPerfil,
    cambiarContrasena,
    actualizarImagenPerfil,
} from "@/modulos/perfil/servicios/perfil.servicio";

export default function usePerfil(userId) {
    const queryClient = useQueryClient();

    const perfilQuery = useQuery({
        queryKey: llaves.perfil.detalle(userId),
        queryFn: obtenerPerfil,
        enabled: !!userId,
        staleTime: 1000 * 60 * 5,
        gcTime: GC_CONSULTAS_GUARDADAS,
    });

    const mutationActualizar = useMutation({
        mutationFn: actualizarDatosPerfil,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: llaves.perfil.todos }),
    });

    const mutationPassword = useMutation({
        mutationFn: cambiarContrasena,
    });

    const mutationImagen = useMutation({
        mutationFn: actualizarImagenPerfil,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: llaves.perfil.todos });
            // La imagen también se muestra en el encabezado
            queryClient.invalidateQueries({ queryKey: llaves.perfil.imagenes });
        },
    });

    return {
        // Datos
        perfil: perfilQuery.data,
        isLoadingPerfil: perfilQuery.isLoading,
        errorPerfil: perfilQuery.error,

        // Funciones
        actualizarDatos: mutationActualizar.mutateAsync,
        cambiarPassword: mutationPassword.mutateAsync,
        actualizarImagen: mutationImagen.mutateAsync,

        // Estados
        isActualizando: mutationActualizar.isPending,
        isCambiandoPassword: mutationPassword.isPending,
        isSubiendoImagen: mutationImagen.isPending,
    };
}
