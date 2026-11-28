import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import {
    obtenerProveedores,
    obtenerProveedor,
    obtenerProveedorYO,
    obtenerProductosRelacionadosProveedor,
    obtenerComprasProveedor,
    obtenerHistorialPreciosProveedor,
    crearProveedor,
    actualizarProveedor,
} from "@/modulos/proveedores/servicios/proveedores.servicio";

export function useProveedores({ buscar = "", activo } = {}) {
    return useQuery({
        queryKey: llaves.proveedores.lista({ buscar, activo }),
        queryFn: () => obtenerProveedores({ buscar, activo }),
        staleTime: 1000 * 60 * 3,
        gcTime: 1000 * 60 * 10,
    });
}

export function useProveedor(idProveedor, enabled = true) {
    return useQuery({
        queryKey: llaves.proveedores.detalle(idProveedor),
        queryFn: () => obtenerProveedor(idProveedor),
        enabled: Boolean(idProveedor) && enabled,
        staleTime: 1000 * 60 * 3,
    });
}

export function useProveedorYO() {
    return useQuery({
        queryKey: llaves.proveedores.yo,
        queryFn: obtenerProveedorYO,
        staleTime: 1000 * 60 * 10,
    });
}

export function useProductosRelacionadosProveedor(idProveedor, enabled = true) {
    return useQuery({
        queryKey: llaves.proveedores.productos(idProveedor),
        queryFn: () => obtenerProductosRelacionadosProveedor(idProveedor),
        enabled: Boolean(idProveedor) && enabled,
        staleTime: 1000 * 60 * 5,
    });
}

export function useComprasProveedor(idProveedor, enabled = true) {
    return useQuery({
        queryKey: llaves.proveedores.compras(idProveedor),
        queryFn: () => obtenerComprasProveedor(idProveedor),
        enabled: Boolean(idProveedor) && enabled,
        staleTime: 1000 * 60 * 3,
    });
}

export function useHistorialPreciosProveedor(idProveedor, enabled = true) {
    return useQuery({
        queryKey: llaves.proveedores.historialPrecios(idProveedor),
        queryFn: () => obtenerHistorialPreciosProveedor(idProveedor),
        enabled: Boolean(idProveedor) && enabled,
        staleTime: 1000 * 60 * 3,
    });
}

export function useCrearProveedor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: crearProveedor,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.todos });
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.yo });
        },
    });
}

export function useActualizarProveedor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ idProveedor, data }) => actualizarProveedor(idProveedor, data),
        onSuccess: (_data, variables) => {
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.todos });
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.detalle(variables?.idProveedor) });
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.yo });
        },
    });
}
