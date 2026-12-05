import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import ui from "@/compartido/ui/controles.module.scss";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { errorGrave } from "@/compartido/utilidades/notificaciones";
import { obtenerVenta } from "@/modulos/ventas/servicios/ventas.servicio";
import { enviarAImprimir } from "@/modulos/ventas/impresion/recibo";

/**
 * Botón "Imprimir recibo" de una venta. Consulta la venta guardada (o usa la
 * que ya está en caché) y la envía a la impresora.
 * `copia`: marca el recibo como reimpresión (historial de ventas).
 */
export default function BotonImprimirRecibo({ idVenta, copia = false, className = "" }) {
    const queryClient = useQueryClient();
    const [preparando, setPreparando] = useState(false);

    const imprimir = async () => {
        setPreparando(true);
        try {
            const venta = await queryClient.fetchQuery({
                queryKey: llaves.ventas.detalle(idVenta),
                queryFn: () => obtenerVenta(idVenta),
                staleTime: 1000 * 60,
            });
            await enviarAImprimir(venta, { copia });
        } catch (error) {
            errorGrave("No se pudo imprimir el recibo", error);
        } finally {
            setPreparando(false);
        }
    };

    return (
        <button type="button" className={`${ui.boton} ${className}`} onClick={imprimir} disabled={preparando || !idVenta}>
            <Printer size={18} />
            {preparando ? "Preparando…" : "Imprimir recibo"}
        </button>
    );
}
