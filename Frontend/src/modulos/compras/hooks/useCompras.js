import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerProductos } from "@/modulos/inventario/servicios/productos.servicio";
import { obtenerBolsillos } from "@/modulos/cierre-dia/servicios/bolsillos.servicio";
import { obtenerCierreDia } from "@/modulos/cierre-dia/servicios/cierre-dia.servicio";
import { GC_CONSULTAS_GUARDADAS } from "@/compartido/servicios/persistenciaConsultas";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { debeUsarCola, esIdLocal } from "@/compartido/servicios/colaOperaciones";
import { encolarCrearCompra, encolarEditarCompra } from "@/modulos/compras/servicios/compras.cola";
import {
    obtenerCompras,
    obtenerCompra,
    obtenerComprasPendientesPago,
    obtenerHistorialPrecios,
    obtenerCompensacionesPendientes,
    obtenerLibroMayor,
    obtenerAlertasCompra,
    crearCompra,
    actualizarCompra,
    recibirCompra,
    registrarPagoCompra,
    anularPagoCompra,
    subirFacturaCompra,
    registrarDevolucionCompra,
    crearCompensacion,
    abonarCompensacion,
} from "@/modulos/compras/servicios/compras.servicio";

// Invalida varias llaves a la vez
function invalidar(queryClient, ...queryKeys) {
    queryKeys.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
}

export function useProductosCompra() {
    const queryClient = useQueryClient();
    return useQuery({
        queryKey: llaves.compras.productos,
        queryFn: obtenerProductos,
        // Es la misma lista que la de Inventario: si Compras aún no la cargó (p. ej. se abre por primera
        // vez sin conexión), se muestra la de Inventario mientras tanto (PLAN_OFFLINE.md, B3).
        placeholderData: () => queryClient.getQueryData(llaves.productos.todos),
        staleTime: 1000 * 60 * 5,
        gcTime: GC_CONSULTAS_GUARDADAS,
    });
}

export function useBolsillosCompra() {
    return useQuery({
        queryKey: llaves.compras.bolsillos,
        queryFn: obtenerBolsillos,
        staleTime: 1000 * 60 * 3,
    });
}

export function useCajasCompra() {
    return useQuery({
        queryKey: llaves.compras.cajas,
        queryFn: async () => {
            const data = await obtenerCierreDia();
            return Array.isArray(data?.cajas) ? data.cajas : [];
        },
        staleTime: 1000 * 60 * 3,
    });
}

export function useCompras(filtros = {}) {
    return useQuery({
        queryKey: llaves.compras.lista(filtros),
        queryFn: () => obtenerCompras(filtros),
        staleTime: 1000 * 60 * 2,
        gcTime: GC_CONSULTAS_GUARDADAS,
    });
}

export function useCompra(idCompra, enabled = true) {
    return useQuery({
        queryKey: llaves.compras.detalle(idCompra),
        queryFn: () => obtenerCompra(idCompra),
        // Una compra creada sin conexión aún no existe en el servidor.
        enabled: Boolean(idCompra) && !esIdLocal(idCompra) && enabled,
        staleTime: 1000 * 60 * 2,
    });
}

export function useComprasPendientesPago() {
    return useQuery({
        queryKey: llaves.compras.pendientesPago,
        queryFn: obtenerComprasPendientesPago,
        staleTime: 1000 * 60 * 2,
    });
}

export function useHistorialPrecios(filtros = {}) {
    return useQuery({
        queryKey: llaves.compras.historialPrecios(filtros),
        queryFn: () => obtenerHistorialPrecios(filtros),
        staleTime: 1000 * 60 * 5,
    });
}

export function useCompensacionesPendientes() {
    return useQuery({
        queryKey: llaves.compras.compensacionesPendientes,
        queryFn: obtenerCompensacionesPendientes,
        staleTime: 1000 * 60 * 2,
    });
}

export function useLibroMayor(filtros = {}) {
    return useQuery({
        queryKey: llaves.compras.libroMayorFiltrado(filtros),
        queryFn: () => obtenerLibroMayor(filtros),
        staleTime: 1000 * 60 * 2,
    });
}

export function useAlertasCompra(idCompra, enabled = true) {
    return useQuery({
        queryKey: llaves.compras.alertas(idCompra),
        queryFn: () => obtenerAlertasCompra(idCompra),
        enabled: Boolean(idCompra) && !esIdLocal(idCompra) && enabled,
        staleTime: 1000 * 60 * 1,
    });
}

/**
 * Crear compra. Sin conexión, o con un proveedor creado sin conexión que aún no se sincroniza, va a
 * la cola (PLAN_OFFLINE.md, B3) y devuelve `{ id_compra: "local:…", _encolado: true }`.
 * Variables: los datos de la compra y, opcional, `nombreProveedor` (para la lista de pendientes).
 */
export function useCrearCompra() {
    const queryClient = useQueryClient();
    const { user } = useSesion();
    return useMutation({
        mutationFn: async ({ nombreProveedor, ...datos }) => {
            if (debeUsarCola(datos)) {
                return { ...(await encolarCrearCompra(datos, user?.id, nombreProveedor)), _encolado: true };
            }
            return crearCompra(datos);
        },
        networkMode: "always",
        onSuccess: () => invalidar(queryClient, llaves.compras.todas, llaves.compras.pendientesPago),
    });
}

/**
 * Editar la cabecera de una compra (también cancelarla). `compra` es el registro mostrado. Sin
 * conexión, o si la compra o el proveedor aún no se sincronizan, va a la cola (`_encolado: true`).
 */
export function useActualizarCompra() {
    const queryClient = useQueryClient();
    const { user } = useSesion();
    return useMutation({
        mutationFn: async ({ idCompra, data, compra }) => {
            if (debeUsarCola(idCompra, data)) {
                const hubo = await encolarEditarCompra(compra || { id_compra: idCompra }, data, user?.id);
                return { _encolado: true, sinCambios: !hubo };
            }
            return actualizarCompra(idCompra, data);
        },
        networkMode: "always",
        onSuccess: (_data, variables) =>
            invalidar(
                queryClient,
                llaves.compras.todas,
                llaves.compras.detalle(variables?.idCompra),
                llaves.compras.pendientesPago,
            ),
    });
}

export function useRecibirCompra() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ idCompra, data }) => recibirCompra(idCompra, data),
        onSuccess: (_data, variables) =>
            invalidar(
                queryClient,
                llaves.compras.todas,
                llaves.compras.detalle(variables?.idCompra),
                llaves.compras.pendientesPago,
                llaves.compras.productos,
            ),
    });
}

export function useRegistrarPagoCompra() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ idCompra, data }) => registrarPagoCompra(idCompra, data),
        onSuccess: (_data, variables) =>
            invalidar(
                queryClient,
                llaves.compras.todas,
                llaves.compras.detalle(variables?.idCompra),
                llaves.compras.pendientesPago,
                llaves.compras.libroMayor,
                llaves.compras.cajas,
                llaves.compras.bolsillos,
            ),
    });
}

export function useAnularPagoCompra() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: anularPagoCompra,
        onSuccess: () =>
            invalidar(
                queryClient,
                llaves.compras.todas,
                // Prefijo de todos los detalles de compra (muestran los pagos).
                ["compra"],
                llaves.compras.pendientesPago,
                llaves.compras.libroMayor,
                llaves.compras.cajas,
                llaves.compras.bolsillos,
            ),
    });
}

export function useSubirFacturaCompra() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ idCompra, archivo }) => subirFacturaCompra(idCompra, archivo),
        onSuccess: (_data, variables) =>
            invalidar(queryClient, llaves.compras.todas, llaves.compras.detalle(variables?.idCompra)),
    });
}

export function useRegistrarDevolucionCompra() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ idCompra, data }) => registrarDevolucionCompra(idCompra, data),
        onSuccess: (_data, variables) =>
            invalidar(
                queryClient,
                llaves.compras.todas,
                llaves.compras.detalle(variables?.idCompra),
                llaves.compras.productos,
                llaves.compras.libroMayor,
            ),
    });
}

export function useCrearCompensacion() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: crearCompensacion,
        onSuccess: () => invalidar(queryClient, llaves.compras.compensacionesPendientes, llaves.compras.libroMayor),
    });
}

export function useAbonarCompensacion() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ idCompensacion, monto }) => abonarCompensacion(idCompensacion, monto),
        onSuccess: () => invalidar(queryClient, llaves.compras.compensacionesPendientes, llaves.compras.libroMayor),
    });
}
