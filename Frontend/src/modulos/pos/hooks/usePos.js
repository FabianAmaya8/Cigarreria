import { useState, useCallback, useMemo, useEffect } from "react";
import { beep } from "@/modulos/pos/utilidades/beep";
import useMesa from "@/modulos/pos/hooks/useMesa";
import useMesas from "@/modulos/pos/hooks/useMesas";
import Swal from "sweetalert2";
import { useSearchParams } from "react-router-dom";
import { primeraMesaLibre } from "@/modulos/pos/utilidades/mesas";

import { POS_CONFIG, intervaloRefrescoMesas } from "@/modulos/pos/configuracion/pos.configuracion";
import { formatMoney } from "@/compartido/utilidades/formato";

export default function usePos() {
    // Desde la vista de Mesas se llega con /pos?mesa=3 para cobrar esa mesa.
    const [parametros] = useSearchParams();
    const [mesaActiva, setMesaActiva] = useState(() => {
        const desdeUrl = Number(parametros.get("mesa"));
        return Number.isInteger(desdeUrl) && desdeUrl > 0 ? desdeUrl : POS_CONFIG.MESA_RAPIDA_ID;
    });
    
    useEffect(() => {
        beep.enabled = POS_CONFIG.SOUND.ENABLED;
    }, []);

    const mesasQuery = useMesas({ refetchInterval: intervaloRefrescoMesas });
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
        // Primer número libre: coincide con las tarjetas disponibles de la vista de Mesas.
        const ocupadas = (mesasQuery.data || []).filter((m) => m.ocupada !== false);
        const nuevoId = primeraMesaLibre([...ocupadas, ...mesasLocal].map((m) => m.id_mesa));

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
    // Abiertas en Redis más las creadas aquí que aún no tienen nada (sin repetir).
    const mesas = useMemo(() => {
        const remotas = mesasQuery.data || [];
        const idsRemotos = new Set(remotas.map((m) => m.id_mesa));
        return [
            ...remotas,
            ...mesasLocal.filter((m) => !idsRemotos.has(m.id_mesa)),
        ];
    }, [mesasQuery.data, mesasLocal]);

    // ======================
    // APODO Y RONDAS
    // ======================
    const asignarApodo = useCallback(
        (apodo) => mesaHook.apodo.mutateAsync(apodo),
        [mesaHook]
    );

    const registrarRonda = useCallback(
        (payload) => mesaHook.ronda.mutateAsync(payload),
        [mesaHook]
    );


    return {
        mesaRapidaId: POS_CONFIG.MESA_RAPIDA_ID,
        mesaActiva,
        cambiarMesa,

        mesas,
        mesa: mesaHook.data,

        crearMesa,
        asignarApodo,
        registrarRonda,

        agregarProducto,
        agregarDistinto,

        cerrarMesa: mesaHook.cerrar.mutateAsync,
        editarProducto,
        editarDistinto,

        metodosPagoQuery: mesaHook.metodosPagoQuery.data || [],
        formatearPrecio,
    };
}
