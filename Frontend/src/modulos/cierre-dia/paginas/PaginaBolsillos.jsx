import useCierreDia from "@/modulos/cierre-dia/hooks/useCierreDia";
import useBolsillos from "@/modulos/cierre-dia/hooks/useBolsillos";
import styles from "@/modulos/cierre-dia/estilos/CierreDia.module.scss";
import EncabezadoCierre from "@/modulos/cierre-dia/componentes/EncabezadoCierre";
import ResumenGeneral from "@/modulos/cierre-dia/componentes/ResumenGeneral";
import ProgresoResumen from "@/modulos/cierre-dia/componentes/ProgresoResumen";
import ListaBolsillos from "@/modulos/cierre-dia/componentes/ListaBolsillos";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { detactarEstadoCierre } from "@/modulos/cierre-dia/utilidades/cierre-dia.utilidades";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { useOperacionesFinanzas } from "@/modulos/finanzas/hooks/useFinanzas";
import { confirmar, errorGrave } from "@/compartido/utilidades/notificaciones";
import { formatMoney } from "@/compartido/utilidades/formato";
import ui from "@/compartido/ui/controles.module.scss";
import Swal from "sweetalert2";

export default function PaginaBolsillos() {
    const { user } = useSesion();
    const { reconstruir, reconstruyendo } = useOperacionesFinanzas();

    // Decisión D6: el administrador recalcula el disponible (Redis) desde MySQL.
    const recalcularDisponible = async () => {
        const seguro = await confirmar({
            icono: "question",
            titulo: "¿Recalcular el disponible?",
            texto: "Se vuelve a calcular desde los movimientos guardados. No mueve dinero.",
            textoConfirmar: "Recalcular",
        });
        if (!seguro) return;
        try {
            const resultado = await reconstruir();
            Swal.fire({
                icon: "success",
                title: "Disponible recalculado",
                html: `Antes: <b>${resultado.anterior_redis === null || resultado.anterior_redis === undefined ? "sin dato" : formatMoney(resultado.anterior_redis)}</b><br>Ahora: <b>${formatMoney(resultado.total)}</b>`,
            });
        } catch (error) {
            errorGrave("No se pudo recalcular", error);
        }
    };
    const { isLoading: isLoadingCierre, error: cierreError } = useCierreDia();

    const {
        bolsillos,
        movimientos,
        totalDisponible,
        totalAsignado,
        totalCierre,
        porcentajeAsignado,
        porcentajeDisponible,
        isLoading: isLoadingBolsillos,
        error: bolsillosError,
        crearBolsillo,
        actualizarBolsillo,
        eliminarBolsillo,
        moverBolsillo,
        hacerPago,
        isCreando,
        isActualizando,
        isEliminando,
        isMoviendo,
        isPagando,
    } = useBolsillos();

    const { estado: estadoCierre, title: titleCierre } = detactarEstadoCierre(
        totalCierre,
        totalAsignado,
        totalDisponible
    );

    const isLoading = isLoadingCierre || isLoadingBolsillos;
    const error = cierreError || bolsillosError;

    if (isLoading) return <Cargando />;
    if (error) return <MensajeError msg="Error al obtener bolsillos" />;

    return (
        <main className={styles.container}>
            <section className={styles.hero}>
                <EncabezadoCierre
                    kicker="Vista de bolsillos"
                    title="Administra tu dinero como si fueran cajitas"
                    lead="Crea, edita y elimina bolsillos para organizar el dinero del cierre con una experiencia simple, clara y pensada para movil."
                    estadoCierre={estadoCierre}
                    titleCierre={titleCierre}
                />
                {user?.rol === 1 && (
                    <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={recalcularDisponible} disabled={reconstruyendo}>
                        <i className="bx bx-refresh" aria-hidden="true" />
                        {reconstruyendo ? "Recalculando..." : "Recalcular disponible"}
                    </button>
                )}
                <ResumenGeneral
                    totalCierre={totalCierre}
                    totalAsignado={totalAsignado}
                    totalDisponible={totalDisponible}
                    porcentajeAsignado={porcentajeAsignado}
                    porcentajeDisponible={porcentajeDisponible}
                    estadoCierre={estadoCierre}
                />
                <ProgresoResumen
                    totalAsignado={totalAsignado}
                    totalDisponible={totalDisponible}
                    porcentajeAsignado={porcentajeAsignado}
                />
            </section>

            <ListaBolsillos
                bolsillos={bolsillos}
                movimientos={movimientos}
                totalDisponible={totalDisponible}
                totalAsignado={totalAsignado}
                totalCierre={totalCierre}
                porcentajeAsignado={porcentajeAsignado}
                porcentajeDisponible={porcentajeDisponible}
                onCreate={crearBolsillo}
                onUpdate={actualizarBolsillo}
                onDelete={eliminarBolsillo}
                onMove={moverBolsillo}
                onPay={hacerPago}
                isCreando={isCreando}
                isActualizando={isActualizando}
                isEliminando={isEliminando}
                isMoviendo={isMoviendo}
                isPagando={isPagando}
            />
        </main>
    );
}
