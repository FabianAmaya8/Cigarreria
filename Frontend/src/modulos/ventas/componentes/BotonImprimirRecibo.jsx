import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import ui from "@/compartido/ui/controles.module.scss";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { errorGrave } from "@/compartido/utilidades/notificaciones";
import { obtenerVenta } from "@/modulos/ventas/servicios/ventas.servicio";
import { enviarAImprimir } from "@/modulos/ventas/impresion/recibo";
import { estaConectado } from "@/compartido/servicios/estadoConexion";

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
            const llave = llaves.ventas.detalle(idVenta);
            let venta;
            if (!estaConectado()) {
                // Sin conexión React Query pausaría fetchQuery hasta que vuelva: se reimprime con
                // el detalle guardado en el dispositivo (PLAN_OFFLINE.md, A2 y A3).
                venta = queryClient.getQueryData(llave);
                if (!venta) throw new Error("Sin conexión con el servidor y sin datos guardados de esta venta.");
            } else {
                try {
                    venta = await queryClient.fetchQuery({
                        queryKey: llave,
                        queryFn: () => obtenerVenta(idVenta),
                        staleTime: 1000 * 60,
                    });
                } catch (error) {
                    // La conexión se perdió en esta misma petición (estado 0): se usa lo guardado,
                    // si existe. Cualquier otro error se muestra como antes.
                    venta = error?.estado === 0 ? queryClient.getQueryData(llave) : undefined;
                    if (!venta) throw error;
                }
            }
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
