import { useMutation, useQueryClient } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import {
    abrirPresentacion,
    actualizarStock,
    ajustarSelladas,
    crearInventario,
    registrarConsumoPropio,
    transferirStock,
} from "@/modulos/inventario/servicios/inventario.servicio";

/**
 * Operaciones de stock por presentación y almacén (REGLAS.md §5).
 * Apertura, transferencia y crear registro: personal (el vendedor carga stock inicial
 * solo en almacenes donde el producto nunca tuvo registro ni movimientos).
 * Consumo propio y ajustes: solo administrador (lo valida el backend).
 */
export default function useOperacionesInventario() {
    const queryClient = useQueryClient();

    const refrescar = () =>
        Promise.all(
            [
                llaves.productos.todos,
                llaves.catalogo.todos,
                llaves.inventario.todo,
                llaves.compras.productos,
                llaves.movimientosInventario.todos,
            ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        );

    const operacion = (funcion) => ({ mutationFn: funcion, onSuccess: refrescar });

    const crearRegistro = useMutation(operacion(crearInventario));
    const ajustarSueltas = useMutation(operacion(({ idInventario, stock }) => actualizarStock({ id_inventario: idInventario, data: { stock } })));
    const transferir = useMutation(operacion(transferirStock));
    const abrir = useMutation(operacion(abrirPresentacion));
    const consumoPropio = useMutation(operacion(registrarConsumoPropio));
    const ajustarSelladasMutacion = useMutation(operacion(ajustarSelladas));

    return {
        crearRegistro: crearRegistro.mutateAsync,
        ajustarSueltas: ajustarSueltas.mutateAsync,
        transferir: transferir.mutateAsync,
        abrir: abrir.mutateAsync,
        consumoPropio: consumoPropio.mutateAsync,
        ajustarSelladas: ajustarSelladasMutacion.mutateAsync,
    };
}
