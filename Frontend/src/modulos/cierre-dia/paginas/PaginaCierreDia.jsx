import useCierreDia from "@/modulos/cierre-dia/hooks/useCierreDia";
import useBolsillos from "@/modulos/cierre-dia/hooks/useBolsillos";
import styles from "@/modulos/cierre-dia/estilos/CierreDia.module.scss";
import EncabezadoCierre from "@/modulos/cierre-dia/componentes/EncabezadoCierre";
import ResumenGeneral from "@/modulos/cierre-dia/componentes/ResumenGeneral";
import ProgresoResumen from "@/modulos/cierre-dia/componentes/ProgresoResumen";
import SelectorRangoFechas from "@/modulos/cierre-dia/componentes/SelectorRangoFechas";
import ResumenCajas from "@/modulos/cierre-dia/componentes/ResumenCajas";
import ResumenVentas from "@/modulos/cierre-dia/componentes/ResumenVentas";
import ListaBolsillos from "@/modulos/cierre-dia/componentes/ListaBolsillos";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { detactarEstadoCierre } from "@/modulos/cierre-dia/utilidades/cierre-dia.utilidades";

export default function PaginaCierreDia() {
    const {
        desde,
        hasta,
        setDesde,
        setHasta,
        cierreDia,
        isLoading: isLoadingCierre,
        error: cierreError,
        guardarCierreDia,
        isGuardando,
    } = useCierreDia();

    const {
        bolsillos,
        totalDisponible,
        totalAsignado,
        totalCierre,
        porcentajeAsignado,
        porcentajeDisponible,
        movimientos,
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
    if (error) return <MensajeError msg="Error al obtener cierre" />;

    return (
        <main className={styles.container}>
            <SelectorRangoFechas desde={desde} hasta={hasta} setDesde={setDesde} setHasta={setHasta} />

            <ResumenCajas cajas={cierreDia.cajas} onRealizarCierre={guardarCierreDia} isGuardandoCierre={isGuardando} />
            <ResumenVentas ventas={cierreDia} />
        </main>
    );
}
