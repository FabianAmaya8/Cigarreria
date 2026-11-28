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

/** tipo: "productos" excluye a los terceros de Recargas y Chance (para compras). */
export function useProveedores({ buscar = "", activo, tipo } = {}) {
    return useQuery({
        queryKey: [...llaves.proveedores.lista({ buscar, activo }), tipo || "todos"],
        queryFn: () => obtenerProveedores({ buscar, activo, tipo }),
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
