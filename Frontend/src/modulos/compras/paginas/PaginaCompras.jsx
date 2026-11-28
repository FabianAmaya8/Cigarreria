import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { usePaginaCompras } from "@/modulos/compras/hooks/usePaginaCompras";
import styles from "@/modulos/compras/estilos/Compras.module.scss";

import EncabezadoCompras from "@/modulos/compras/componentes/EncabezadoCompras";
import FiltrosCompras from "@/modulos/compras/componentes/FiltrosCompras";
import EstadisticasCompras from "@/modulos/compras/componentes/EstadisticasCompras";
import TablaCompras from "@/modulos/compras/componentes/TablaCompras";
import SeccionesSecundariasCompras from "@/modulos/compras/componentes/SeccionesSecundariasCompras";
import ModalesCompras from "@/modulos/compras/componentes/ModalesCompras";

export default function PaginaCompras() {
    const page = usePaginaCompras();

    if (page.isLoading) return <Cargando />;
    if (page.error) {
        return <MensajeError msg={page.error.message || "No se pudieron cargar las compras"} />;
    }

    return (
        <main className={styles.pageShell}>
            <EncabezadoCompras
                styles={styles}
                onNewCompra={page.openCreate}
                onNewCompensacion={() => page.setOpenCompensacion(true)}
            />

            <FiltrosCompras
                styles={styles}
                busqueda={page.busqueda}
                setBusqueda={page.setBusqueda}
                idProveedor={page.idProveedor}
                setIdProveedor={page.setIdProveedor}
                estadoPago={page.estadoPago}
                setEstadoPago={page.setEstadoPago}
                estadoRecepcion={page.estadoRecepcion}
                setEstadoRecepcion={page.setEstadoRecepcion}
                proveedores={page.proveedores || []}
            />

            <EstadisticasCompras styles={styles} stats={page.stats} />

            <TablaCompras
                styles={styles}
                compras={page.comprasFiltradas}
                onView={page.setCompraDetalleId}
                onEdit={page.openEdit}
                onReceive={page.setCompraRecepcion}
                onPay={page.setCompraPago}
                onReturn={page.setCompraDevolucion}
            />

            <SeccionesSecundariasCompras
                styles={styles}
                compensacionesPendientes={page.compensacionesPendientes || []}
                productos={page.productos || []}
                proveedores={page.proveedores || []}
                bolsillos={page.bolsillos || []}
                cajas={page.cajas || []}
                onAbonarCompensacion={page.setCompensacionAbono}
            />

            <ModalesCompras page={page} styles={styles} />
        </main>
    );
}
