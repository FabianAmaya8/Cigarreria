import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import {
    actualizarUsuario,
    crearUsuario,
    eliminarUsuario,
    fusionarUsuario,
    obtenerClientes,
    obtenerUsuario,
    obtenerUsuarios,
    restablecerContrasena,
} from "@/modulos/usuarios/servicios/usuarios.servicio";

export function useUsuarios() {
    return useQuery({
        queryKey: llaves.usuarios.todos,
        queryFn: obtenerUsuarios,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 10,
    });
}

/** Clientes activos (rol 3). */
export function useClientes() {
    return useQuery({
        queryKey: llaves.usuarios.clientes,
        queryFn: obtenerClientes,
        staleTime: 1000 * 60 * 5,
    });
}

export function useUsuario(idUsuario) {
    return useQuery({
        queryKey: llaves.usuarios.detalle(idUsuario),
        queryFn: () => obtenerUsuario(idUsuario),
        enabled: Boolean(idUsuario),
    });
}

/** Crear usuario o cliente; refresca las listas de usuarios y clientes. */
export function useCrearUsuario() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: crearUsuario,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: llaves.usuarios.todos }),
    });
}

/** Editar, restablecer contraseña, eliminar y fusionar duplicados. */
export function useGestionUsuarios() {
    const queryClient = useQueryClient();
    // Fusionar o eliminar cambia también las deudas y sus nombres.
    const refrescar = () =>
        Promise.all(
            [llaves.usuarios.todos, llaves.deudas.lista, ["deudaUsuario"]].map((queryKey) =>
                queryClient.invalidateQueries({ queryKey }),
            ),
        );

    const actualizar = useMutation({ mutationFn: ({ id, datos }) => actualizarUsuario(id, datos), onSuccess: refrescar });
    const restablecer = useMutation({ mutationFn: ({ id, datos }) => restablecerContrasena(id, datos), onSuccess: refrescar });
    const eliminar = useMutation({ mutationFn: eliminarUsuario, onSuccess: refrescar });
    const fusionar = useMutation({ mutationFn: ({ id, idDestino }) => fusionarUsuario(id, idDestino), onSuccess: refrescar });

    return {
        actualizar: actualizar.mutateAsync,
        restablecer: restablecer.mutateAsync,
        eliminar: eliminar.mutateAsync,
        fusionar: fusionar.mutateAsync,
    };
}
