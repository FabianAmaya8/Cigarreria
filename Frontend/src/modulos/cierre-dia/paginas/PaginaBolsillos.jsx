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

export default function PaginaBolsillos() {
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
