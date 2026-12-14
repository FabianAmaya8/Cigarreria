import ModalCompra from "@/modulos/compras/componentes/ModalCompra";
import ModalDetalleCompra from "@/modulos/compras/componentes/ModalDetalleCompra";
import ModalRecepcion from "@/modulos/compras/componentes/ModalRecepcion";
import ModalPago from "@/modulos/compras/componentes/ModalPago";
import ModalDevolucion from "@/modulos/compras/componentes/ModalDevolucion";
import ModalCompensacion from "@/modulos/compras/componentes/ModalCompensacion";
import { useState } from "react";
import ModalAbonoCompensacion from "@/modulos/compras/componentes/ModalAbonoCompensacion";
import { useAnularPagoCompra, useSubirFacturaCompra } from "@/modulos/compras/hooks/useCompras";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";

export default function ModalesCompras({ page, styles }) {
    const {
        openForm, modoForm, compraEditar, closeForm, handleCrearCompra, handleActualizarCompra,
        isCreating, isUpdating,
        compraDetalleId, compraDetalle, alertas, setCompraDetalleId,
        setCompraRecepcion, setCompraPago, setCompraDevolucion, setOpenCompensacion,
        compraRecepcion, handleRecepcion, isReceiving,
        compraPago, cajas, bolsillos, handlePago, isPaying,
        compraDevolucion, handleDevolucion, isReturning,
        openCompensacion, handleCompensacion, isCompensating,
        compensacionAbono, setCompensacionAbono, handleAbono, isAbonando,
        setModoForm, setCompraEditar, setOpenForm,
    } = page;

    const anularPago = useAnularPagoCompra();
    const subirFactura = useSubirFacturaCompra();
    // Datos con los que se abre la compensación (p. ej. desde un pago hecho con caja).
    const [compensacionInicial, setCompensacionInicial] = useState({});

    return (
        <>
            <ModalCompra
                open={openForm}
                mode={modoForm}
                initialCompra={compraEditar}
                proveedores={page.proveedores || []}
                productos={page.productos || []}
                onClose={closeForm}
                onSubmit={modoForm === "create" ? handleCrearCompra : handleActualizarCompra}
                onCancelarCompra={page.handleCancelarCompra}
                isSubmitting={isCreating || isUpdating}
            />
            <ModalDetalleCompra
                open={Boolean(compraDetalleId)}
                compra={compraDetalle}
                alertas={alertas}
                onClose={() => setCompraDetalleId(null)}
                onEdit={() => {
                    setModoForm("edit");
                    setCompraEditar(compraDetalle);
                    setCompraDetalleId(null);
                    setOpenForm(true);
                }}
                onReceive={() => setCompraRecepcion(compraDetalle)}
                onPay={() => setCompraPago(compraDetalle)}
                onReturn={() => setCompraDevolucion(compraDetalle)}
                onCompensate={(datos = {}) => {
                    setCompensacionInicial(datos);
                    setOpenCompensacion(true);
                }}
                subiendoFactura={subirFactura.isPending}
                onSubirFactura={async (archivo) => {
                    try {
                        await subirFactura.mutateAsync({ idCompra: compraDetalle.id_compra, archivo });
                        notificar("Factura guardada");
                    } catch (error) {
                        errorGrave("No se pudo subir la factura", error);
                    }
                }}
                onAnularPago={async (pago) => {
                    try {
                        await anularPago.mutateAsync(pago.id_pago_compra);
                        notificar("Pago anulado");
                    } catch (error) {
                        errorGrave("No se pudo anular el pago", error);
                    }
                }}
            />
            <ModalRecepcion
                open={Boolean(compraRecepcion)}
                compra={compraRecepcion}
                onClose={() => setCompraRecepcion(null)}
                onSubmit={handleRecepcion}
                isSubmitting={isReceiving}
            />
            <ModalPago
                open={Boolean(compraPago)}
                compra={compraPago}
                cajas={cajas || []}
                bolsillos={bolsillos || []}
                onClose={() => setCompraPago(null)}
                onSubmit={handlePago}
                isSubmitting={isPaying}
            />
            <ModalDevolucion
                open={Boolean(compraDevolucion)}
                compra={compraDevolucion}
                onClose={() => setCompraDevolucion(null)}
                onSubmit={handleDevolucion}
                isSubmitting={isReturning}
            />
            <ModalCompensacion
                open={openCompensacion}
                cajas={cajas || []}
                bolsillos={bolsillos || []}
                onClose={() => setOpenCompensacion(false)}
                onSubmit={handleCompensacion}
                isSubmitting={isCompensating}
                initialData={compensacionInicial}
            />
            <ModalAbonoCompensacion
                open={Boolean(compensacionAbono)}
                compensacion={compensacionAbono}
                onClose={() => setCompensacionAbono(null)}
                onSubmit={handleAbono}
                isSubmitting={isAbonando}
            />
        </>
    );
}
