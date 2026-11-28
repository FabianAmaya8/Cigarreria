import ModalCompra from "@/modulos/compras/componentes/ModalCompra";
import ModalDetalleCompra from "@/modulos/compras/componentes/ModalDetalleCompra";
import ModalRecepcion from "@/modulos/compras/componentes/ModalRecepcion";
import ModalPago from "@/modulos/compras/componentes/ModalPago";
import ModalDevolucion from "@/modulos/compras/componentes/ModalDevolucion";
import ModalCompensacion from "@/modulos/compras/componentes/ModalCompensacion";
import ModalAbonoCompensacion from "@/modulos/compras/componentes/ModalAbonoCompensacion";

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
                onCompensate={() => setOpenCompensacion(true)}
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
                initialData={{}}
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
