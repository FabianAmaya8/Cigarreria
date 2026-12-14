import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion.jsx";
import Swal from "sweetalert2";
import { TIPOS, activarEnvio, colaDisponible } from "@/compartido/servicios/colaOperaciones";
import { prefijosDeDominios } from "@/compartido/servicios/dominiosSincronizacion";

// Dominios que cambian las operaciones de la cola (compras y proveedores, sección 3).
const DOMINIOS_COLA = ["proveedores", "compras"];

/**
 * Aviso de una operación que el servidor rechazó (duplicado, conflicto…). No interrumpe: un aviso
 * en la esquina con acceso a la pantalla de pendientes, donde se resuelve (PLAN_OFFLINE.md, B3).
 */
async function avisarProblema(operacion) {
    const tipo = TIPOS[operacion.tipo]?.descripcion || "Operación";
    const titulo =
        operacion.error?.codigo === "PROVEEDOR_DUPLICADO"
            ? "Proveedor posiblemente duplicado"
            : operacion.error?.codigo === "CONFLICTO_EDICION"
              ? "Cambio hecho también en otro dispositivo"
              : `No se pudo sincronizar: ${tipo.toLowerCase()}`;
    const { isConfirmed } = await Swal.fire({
        toast: true,
        position: "top-end",
        icon: "warning",
        title: titulo,
        text: operacion.error?.mensaje || "",
        showConfirmButton: true,
        confirmButtonText: "Revisar",
        confirmButtonColor: "var(--btn-primary-bg)",
        showCloseButton: true,
        timer: 15000,
        timerProgressBar: true,
    });
    if (!isConfirmed) return;
    // Este componente está fuera del enrutador: se usa la instancia del router directamente.
    const { default: router } = await import("@/app/router.jsx");
    router.navigate("/pendientes");
}

/**
 * Envía la cola de operaciones sin conexión del usuario con sesión (PLAN_OFFLINE.md, B2).
 * Al cerrar sesión o expirar el token se detiene, pero la cola se conserva (D2) y se envía
 * cuando ese mismo usuario vuelve a entrar. No dibuja nada. Solo Tauri.
 */
export default function GestorColaOperaciones() {
    const queryClient = useQueryClient();
    const { user, isAuthenticated } = useSesion();
    const idUsuario = isAuthenticated ? user?.id ?? null : null;

    useEffect(() => {
        if (!colaDisponible() || idUsuario === null) return undefined;
        activarEnvio(idUsuario, {
            // El canal en tiempo real también avisa; esto actualiza al momento esta ventana.
            alAplicarOperacion: () => {
                (prefijosDeDominios(DOMINIOS_COLA) || []).forEach((queryKey) =>
                    queryClient.invalidateQueries({ queryKey }),
                );
            },
            alProblemaOperacion: (operacion) => {
                avisarProblema(operacion).catch(() => {});
            },
        });
        return () => activarEnvio(null);
    }, [queryClient, idUsuario]);

    return null;
}
