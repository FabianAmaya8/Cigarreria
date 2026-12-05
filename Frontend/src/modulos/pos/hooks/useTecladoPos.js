import { useEffect } from "react";
import { POS_CONFIG } from "@/modulos/pos/configuracion/pos.configuracion";

export default function useTecladoPos({
    onMesaRapida,
    onMesaNueva,
    onMesaAnterior,
    onMesaSiguiente,
    onAbrirProducto,
    onAbrirRonda,
    onAbrirRecarga,
    onAbrirChance,
    onCerrarVenta,
    onCerrarDeuda,
    onCerrarModal,
    onConfirmarModal,
    onFocusEscaner,
    onCambioAlmacen,
    activo = true,
}) {
    useEffect(() => {
        if (!activo) return undefined;

        const accionesPorTecla = {
            [POS_CONFIG.HOTKEYS.MESA_RAPIDA.key]: onMesaRapida,
            [POS_CONFIG.HOTKEYS.MESA_ANTERIOR.key]: onMesaAnterior,
            [POS_CONFIG.HOTKEYS.MESA_SIGUIENTE.key]: onMesaSiguiente,
            [POS_CONFIG.HOTKEYS.NUEVA_MESA.key]: onMesaNueva,
            [POS_CONFIG.HOTKEYS.CONSULTAR_PRODUCTO.key]: onAbrirProducto,
            [POS_CONFIG.HOTKEYS.AGREGAR_RONDA.key]: onAbrirRonda,
            [POS_CONFIG.HOTKEYS.CERRAR_VENTA.key]: onCerrarVenta,
            [POS_CONFIG.HOTKEYS.CERRAR_DEUDA.key]: onCerrarDeuda,
            [POS_CONFIG.HOTKEYS.AGREGAR_RECARGA.key]: onAbrirRecarga,
            [POS_CONFIG.HOTKEYS.AGREGAR_CHANCE.key]: onAbrirChance,
            [POS_CONFIG.HOTKEYS.CERRAR_MODAL.key]: onCerrarModal,
            [POS_CONFIG.HOTKEYS.CONFIRMAR.key]: onConfirmarModal,
            [POS_CONFIG.HOTKEYS.FOCUS_ESCANER.key]: onFocusEscaner,
            [POS_CONFIG.HOTKEYS.CAMBIO_ALMACEN.key]: onCambioAlmacen,
        };

        const handleKeyDown = (e) => {
            const accion = accionesPorTecla[e.key];

            if (!accion) return;

            // Enter sobre un botón o enlace conserva su acción normal; en un
            // área de texto, hace salto de línea.
            const etiqueta = e.target?.tagName;
            const editable = ["INPUT", "TEXTAREA", "SELECT"].includes(etiqueta) || e.target?.isContentEditable;
            if (e.key === POS_CONFIG.HOTKEYS.CONFIRMAR.key && ["BUTTON", "A", "TEXTAREA"].includes(etiqueta)) return;
            // La flecha arriba y "|" se usan al escribir: solo actúan fuera de los campos.
            if (
                editable &&
                [POS_CONFIG.HOTKEYS.CAMBIO_ALMACEN.key, POS_CONFIG.HOTKEYS.FOCUS_ESCANER.key].includes(e.key)
            ) {
                return;
            }

            e.preventDefault();
            accion?.();
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [
        activo,
        onMesaRapida,
        onMesaNueva,
        onMesaAnterior,
        onMesaSiguiente,
        onAbrirProducto,
        onAbrirRonda,
        onAbrirRecarga,
        onAbrirChance,
        onCerrarVenta,
        onCerrarDeuda,
        onCerrarModal,
        onConfirmarModal,
        onFocusEscaner,
        onCambioAlmacen,
    ]);
}
