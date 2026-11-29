import { useState, useCallback, useMemo, useEffect } from "react";
import { beep } from "@/modulos/pos/utilidades/beep";
import useMesa from "@/modulos/pos/hooks/useMesa";
import useMesas from "@/modulos/pos/hooks/useMesas";
import Swal from "sweetalert2";

import { POS_CONFIG } from "@/modulos/pos/configuracion/pos.configuracion";
import { formatMoney } from "@/compartido/utilidades/formato";

export default function usePos() {
    const [mesaActiva, setMesaActiva] = useState(
        POS_CONFIG.MESA_RAPIDA_ID);
    
    useEffect(() => {
        beep.enabled = POS_CONFIG.SOUND.ENABLED;
    }, []);

    const mesasQuery = useMesas();
    const [mesasLocal, setMesasLocal] = useState([]);
    const mesaHook = useMesa(mesaActiva);

    // ======================
    // MEMO FUNCTIONS
    // ======================
    const cambiarMesa = useCallback((idMesa) => {
        setMesaActiva(idMesa);
    }, []);

    const formatearPrecio = formatMoney;

    // ======================
    // AGREGAR PRODUCTO
    // ======================
    const agregarProducto = useCallback(
        async (entrada, cantidad, idAlmacen) => {
            try {
                // Lector: código de barras. Lista del POS: { id_presentacion } (también sin código).
                const identificador =
                    typeof entrada === "object" && entrada !== null
                        ? { id_presentacion: entrada.id_presentacion }
                        : { codigo_barras: String(entrada).trim() };
                const mesaActualizada = await mesaHook.agregarProducto.mutateAsync({
                    ...identificador,
                    cantidad,
                    id_almacen: idAlmacen,
                });

                beep.play("scan");
                return mesaActualizada;
            } catch (error) {
                beep.play("error");
                Swal.fire({
                    toast: true,
                    position: "top-end",
                    icon: "error",
                    title: error?.message || "Error al agregar producto",
                    showConfirmButton: false,
                    timer: 3000,
                });
                return null;
            }
        },
        [mesaHook]
    );

    // ======================
    // CREAR MESA
    // ======================
    const crearMesa = useCallback(() => {
        const todasLasMesas = [
            ...(mesasQuery.data || []),
            ...mesasLocal,
        ];

        const ids = todasLasMesas
            .map(m => m.id_mesa)
            .filter(id => id !== POS_CONFIG.MESA_RAPIDA_ID);

        const nuevoId = ids.length ? Math.max(...ids) + 1 : 1;

        const nuevaMesa = {
            id_mesa: nuevoId,
            estado: "abierta",
            productos: [],
            recargas: [],
            chance: [],
            adicionales: [],
            total: 0,
            esLocal: true,
        };

        setMesasLocal(prev => [...prev, nuevaMesa]);
        setMesaActiva(nuevoId);

        beep.play("scan");
    }, [mesasQuery.data, mesasLocal]);

    // ======================
    // DISTINTOS
    // ======================
    const agregarDistinto = useCallback(async (tipo, valor, descripcion) => {
        try {
            const mutacion = {
                recarga: mesaHook.recarga,
                chance: mesaHook.chance,
                adicional: mesaHook.adicional,
            }[tipo];
            await mutacion.mutateAsync({ valor, descripcion });

            beep.play("scan");
        } catch (error) {
            beep.play("error");
            Swal.fire({
                toast: true,
                position: "top-end",
                icon: "error",
                title: error?.message || "Error al agregar",
                showConfirmButton: false,
                timer: 2000,
            });
        }
    }, [mesaHook]);

    // ======================
    //  EDITAR PRODUCTO
    // ======================
    const editarProducto = useCallback(async (idPresentacion, cantidad) => {
        try {
            await mesaHook.editarProducto.mutateAsync({ id_presentacion: idPresentacion, cantidad });
            beep.play("scan");
        } catch (error) {
            beep.play("error");
            Swal.fire({
                toast: true,
                position: "top-end",
                icon: "error",
                title: error?.message || "Error al agregar",
                showConfirmButton: false,
                timer: 2000,
            });
        }
    }, [mesaHook]);

    // ======================
    //  EDITAR DISTINTO
    // ======================
    const editarDistinto = useCallback(async (tipo,valor, idDistinto) => {
        try {
            const campoId = { recarga: "id_recarga", chance: "id_chance", adicional: "id_adicional" }[tipo];
            await mesaHook.editarDistinto.mutateAsync({ tipo, valor, [campoId]: idDistinto });

            beep.play("scan");
        } catch (error) {
            beep.play("error");
            Swal.fire({
                toast: true,
                position: "top-end",
                icon: "error",
                title: error?.message || "Error al agregar",
                showConfirmButton: false,
                timer: 2000,
            });
        }
    }, [mesaHook]);

    // ======================
    // MEMO
    // ======================
    const mesas = useMemo(() => {
        return [
            ...(mesasQuery.data || []),
            ...mesasLocal,
        ];
    }, [mesasQuery.data, mesasLocal]);


    return {
        mesaRapidaId: POS_CONFIG.MESA_RAPIDA_ID,
        mesaActiva,
        cambiarMesa,

        mesas,
        mesa: mesaHook.data,

        crearMesa,

        agregarProducto,
        agregarDistinto,

        cerrarMesa: mesaHook.cerrar.mutateAsync,
        editarProducto,
        editarDistinto,

        metodosPagoQuery: mesaHook.metodosPagoQuery.data || [],
        formatearPrecio,
    };
}
