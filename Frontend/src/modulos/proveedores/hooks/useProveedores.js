import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import useOperacionesPendientes from "@/compartido/hooks/useOperacionesPendientes";
import { debeUsarCola, esIdLocal } from "@/compartido/servicios/colaOperaciones";
import {
    encolarCrearProveedor,
    encolarEditarProveedor,
    superponerProveedores,
} from "@/modulos/proveedores/servicios/proveedores.cola";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { GC_CONSULTAS_GUARDADAS } from "@/compartido/servicios/persistenciaConsultas";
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

/**
 * tipo: "productos" excluye a los terceros de Recargas y Chance (para compras).
 * En la app instalada la lista incluye lo creado o editado sin conexión aún sin sincronizar
 * (marcado con `_pendiente`; PLAN_OFFLINE.md, B3).
 */
export function useProveedores({ buscar = "", activo, tipo } = {}) {
    const consulta = useQuery({
        queryKey: [...llaves.proveedores.lista({ buscar, activo }), tipo || "todos"],
        queryFn: () => obtenerProveedores({ buscar, activo, tipo }),
        staleTime: 1000 * 60 * 3,
        gcTime: GC_CONSULTAS_GUARDADAS,
    });
    const { operaciones } = useOperacionesPendientes();
    const data = useMemo(
        () => superponerProveedores(consulta.data, operaciones, { buscar, activo, tipo }),
        [consulta.data, operaciones, buscar, activo, tipo],
    );
    return { ...consulta, data };
}

export function useProveedor(idProveedor, enabled = true) {
    return useQuery({
        queryKey: llaves.proveedores.detalle(idProveedor),
        queryFn: () => obtenerProveedor(idProveedor),
        // Un proveedor creado sin conexión aún no existe en el servidor.
        enabled: Boolean(idProveedor) && !esIdLocal(idProveedor) && enabled,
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
        enabled: Boolean(idProveedor) && !esIdLocal(idProveedor) && enabled,
        staleTime: 1000 * 60 * 5,
    });
}

export function useComprasProveedor(idProveedor, enabled = true) {
    return useQuery({
        queryKey: llaves.proveedores.compras(idProveedor),
        queryFn: () => obtenerComprasProveedor(idProveedor),
        enabled: Boolean(idProveedor) && !esIdLocal(idProveedor) && enabled,
        staleTime: 1000 * 60 * 3,
    });
}

export function useHistorialPreciosProveedor(idProveedor, enabled = true) {
    return useQuery({
        queryKey: llaves.proveedores.historialPrecios(idProveedor),
        queryFn: () => obtenerHistorialPreciosProveedor(idProveedor),
        enabled: Boolean(idProveedor) && !esIdLocal(idProveedor) && enabled,
        staleTime: 1000 * 60 * 3,
    });
}

/**
 * Crear proveedor. Sin conexión (app instalada) va a la cola y devuelve el proveedor con
 * `_encolado: true`; con conexión, como siempre.
 */
export function useCrearProveedor() {
    const queryClient = useQueryClient();
    const { user } = useSesion();
    return useMutation({
        mutationFn: async (datos) => {
            if (debeUsarCola(datos)) return { ...(await encolarCrearProveedor(datos, user?.id)), _encolado: true };
            return crearProveedor(datos);
        },
        // La cola no depende de la red (la petición en línea ya maneja su propio caso sin conexión).
        networkMode: "always",
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.todos });
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.yo });
        },
    });
}

/**
 * Editar proveedor. `proveedor` es el registro mostrado (para saber qué cambió y con qué valores se
 * editó). Sin conexión, o si el proveedor aún no se sincronizó, va a la cola (`_encolado: true`).
 */
export function useActualizarProveedor() {
    const queryClient = useQueryClient();
    const { user } = useSesion();
    return useMutation({
        mutationFn: async ({ idProveedor, data, proveedor }) => {
            if (debeUsarCola(idProveedor, data)) {
                const hubo = await encolarEditarProveedor(proveedor || { id_proveedor: idProveedor }, data, user?.id);
                return { _encolado: true, sinCambios: !hubo };
            }
            return actualizarProveedor(idProveedor, data);
        },
        networkMode: "always",
        onSuccess: (_data, variables) => {
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.todos });
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.detalle(variables?.idProveedor) });
            queryClient.invalidateQueries({ queryKey: llaves.proveedores.yo });
        },
    });
}
