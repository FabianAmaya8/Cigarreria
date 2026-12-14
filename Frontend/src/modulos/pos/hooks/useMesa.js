import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { POS_CONFIG, intervaloRefrescoMesas } from "@/modulos/pos/configuracion/pos.configuracion";
import {
    fetchMesa,
    agregarProductoMesa,
    editarProductoMesa,
    editarDistintoMesa,
    agregarRecarga,
    agregarChance,
    agregarAdicional,
    cerrarMesa,
    abonarMesa,
    fetchMetodosPago,
    asignarApodoMesa,
    registrarRonda,
} from "@/modulos/pos/servicios/pos.servicio";

export default function useMesa(idMesa) {
    const queryClient = useQueryClient();

    // ======================
    // MESA ACTIVA
    // ======================
    const mesaQuery = useQuery({
        queryKey: llaves.pos.mesa(idMesa),
        queryFn: () => fetchMesa(idMesa),
        enabled: !!idMesa,
        staleTime: 30 * 1000,          // 🔥 NO refetch por render
        refetchOnWindowFocus: false,
        refetchOnMount: false,
        // Otros dispositivos (rondas desde el celular) pueden cambiar la mesa.
        refetchInterval: intervaloRefrescoMesas,
    });

    // ======================
    // MÉTODOS DE PAGO (GLOBAL)
    // ======================
    const metodosPagoQuery = useQuery({
        queryKey: llaves.pos.metodosPago,
        queryFn: fetchMetodosPago,
        staleTime: Infinity,
        gcTime: Infinity,
        refetchOnWindowFocus: false,
        refetchOnMount: false,
    });

    // La respuesta trae la mesa actualizada: se guarda directamente y se
    // refresca el listado (resumen, apodo y estado de ocupación).
    const invalidateMesa = (mesaActualizada) => {
        if (mesaActualizada && typeof mesaActualizada === "object" && mesaActualizada.id_mesa === idMesa) {
            queryClient.setQueryData(llaves.pos.mesa(idMesa), mesaActualizada);
        } else {
            queryClient.invalidateQueries({
                queryKey: llaves.pos.mesa(idMesa),
                exact: true,
            });
        }
        queryClient.invalidateQueries({ queryKey: llaves.pos.mesas, exact: true });
    };

    // ======================
    // MUTATIONS
    // ======================
    const agregarProducto = useMutation({
        mutationFn: (payload) => agregarProductoMesa(idMesa, payload),
        onSuccess: invalidateMesa,
    });

    const editarProducto = useMutation({
        mutationFn: (payload) => editarProductoMesa(idMesa, payload),
        onSuccess: invalidateMesa,
    });

    const editarDistinto = useMutation({
        mutationFn: (payload) => editarDistintoMesa(idMesa, payload),
        onSuccess: invalidateMesa,
    });

    const recarga = useMutation({
        mutationFn: ({ valor, descripcion }) => agregarRecarga(idMesa, valor, descripcion),
        onSuccess: invalidateMesa,
    });

    const chance = useMutation({
        mutationFn: ({ valor, descripcion }) => agregarChance(idMesa, valor, descripcion),
        onSuccess: invalidateMesa,
    });

    const adicional = useMutation({
        mutationFn: ({ valor, descripcion }) => agregarAdicional(idMesa, valor, descripcion),
        onSuccess: invalidateMesa,
    });

    const apodo = useMutation({
        mutationFn: (texto) => asignarApodoMesa(idMesa, texto),
        onSuccess: invalidateMesa,
    });

    const ronda = useMutation({
        mutationFn: (payload) => registrarRonda(idMesa, payload),
        onSuccess: invalidateMesa,
    });

    // Tras una venta cambian el inventario, las ventas y el listado de mesas.
    const refrescarTrasVenta = () =>
        [llaves.catalogo.todos, llaves.productos.todos, llaves.pos.mesas, llaves.ventas.todas].forEach((queryKey) =>
            queryClient.invalidateQueries({ queryKey }),
        );

    const cerrar = useMutation({
        mutationFn: (payload) => cerrarMesa(idMesa, payload),
        onSuccess: () => {
            refrescarTrasVenta();
            queryClient.removeQueries({
                queryKey: llaves.pos.mesa(idMesa),
            });
        },
    });

    // Abono parcial: la respuesta trae la mesa con lo que queda (o null si se cerró).
    const abonar = useMutation({
        mutationFn: (payload) => abonarMesa(idMesa, payload),
        onSuccess: (resultado) => {
            refrescarTrasVenta();
            if (resultado?.mesa) {
                queryClient.setQueryData(llaves.pos.mesa(idMesa), resultado.mesa);
            } else {
                queryClient.removeQueries({ queryKey: llaves.pos.mesa(idMesa) });
            }
        },
    });

    return {
        ...mesaQuery,
        agregarProducto,
        editarProducto,
        editarDistinto,
        recarga,
        chance,
        adicional,
        apodo,
        ronda,
        cerrar,
        abonar,
        metodosPagoQuery,
    };
}
