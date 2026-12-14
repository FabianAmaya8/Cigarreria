import { useMemo, useState } from "react";
import Swal from "sweetalert2";
import {
    useActualizarCompra,
    useAbonarCompensacion,
    useAlertasCompra,
    useBolsillosCompra,
    useCajasCompra,
    useCompra,
    useCompras,
    useCompensacionesPendientes,
    useCrearCompra,
    useCrearCompensacion,
    useProductosCompra,
    useRecibirCompra,
    useRegistrarDevolucionCompra,
    useRegistrarPagoCompra,
} from "@/modulos/compras/hooks/useCompras";
import { useProveedores } from "@/modulos/proveedores/hooks/useProveedores";
import { getProveedorNombre } from "@/modulos/compras/utilidades/compras.utilidades";
import useOperacionesPendientes from "@/compartido/hooks/useOperacionesPendientes";
import { descartarOperacion, esIdLocal } from "@/compartido/servicios/colaOperaciones";
import { superponerCompras } from "@/modulos/compras/servicios/compras.cola";

export function usePaginaCompras() {
    const [busqueda, setBusqueda] = useState("");
    const [idProveedor, setIdProveedor] = useState("");
    const [estadoPago, setEstadoPago] = useState("");
    const [estadoRecepcion, setEstadoRecepcion] = useState("");

    const [openForm, setOpenForm] = useState(false);
    const [modoForm, setModoForm] = useState("create");
    const [compraEditar, setCompraEditar] = useState(null);
    const [compraDetalleId, setCompraDetalleId] = useState(null);
    const [compraRecepcion, setCompraRecepcion] = useState(null);
    const [compraPago, setCompraPago] = useState(null);
    const [compraDevolucion, setCompraDevolucion] = useState(null);
    const [openCompensacion, setOpenCompensacion] = useState(false);
    const [compensacionAbono, setCompensacionAbono] = useState(null);

    const filtros = useMemo(
        () => ({
            id_proveedor: idProveedor || undefined,
            estado_pago: estadoPago || undefined,
            estado_recepcion: estadoRecepcion || undefined,
        }),
        [idProveedor, estadoPago, estadoRecepcion],
    );

    const comprasQuery = useCompras(filtros);
    const { data: proveedores } = useProveedores({ tipo: "productos" });
    const { data: productos } = useProductosCompra();
    const { data: cajas } = useCajasCompra();
    const { data: bolsillos } = useBolsillosCompra();
    const { data: compensacionesPendientes } = useCompensacionesPendientes();

    const compraDetalleQuery = useCompra(
        compraDetalleId,
        Boolean(compraDetalleId),
    );
    const alertasQuery = useAlertasCompra(
        compraDetalleId,
        Boolean(compraDetalleId),
    );

    const crearCompra = useCrearCompra();
    const actualizarCompra = useActualizarCompra();
    const recibirCompra = useRecibirCompra();
    const registrarPagoCompra = useRegistrarPagoCompra();
    const registrarDevolucionCompra = useRegistrarDevolucionCompra();
    const crearCompensacion = useCrearCompensacion();
    const abonarCompensacion = useAbonarCompensacion();

    // Lo creado o editado sin conexión, encima de lo del servidor (PLAN_OFFLINE.md, B3).
    const { operaciones } = useOperacionesPendientes();
    const compras = useMemo(
        () => superponerCompras(comprasQuery.data || [], operaciones, proveedores, filtros),
        [comprasQuery.data, operaciones, proveedores, filtros],
    );

    // Con ediciones sin sincronizar se muestra la versión superpuesta de la lista.
    const compraLista = compras.find((item) => item.id_compra === compraDetalleId);
    const compraDetalle =
        (compraLista?._pendiente ? { ...(compraDetalleQuery.data || {}), ...compraLista } : null) ||
        compraDetalleQuery.data ||
        compraLista ||
        null;

    const comprasFiltradas = useMemo(() => {
        const term = busqueda.trim().toLowerCase();

        return compras.filter(
            (compra) =>
                !term ||
                String(compra.numero_factura || "")
                    .toLowerCase()
                    .includes(term) ||
                String(compra.id_compra).includes(term) ||
                getProveedorNombre(compra).toLowerCase().includes(term),
        );
    }, [compras, busqueda]);

    const stats = useMemo(
        () => ({
            total: compras.length,
            pendientesPago: compras.filter(
                (item) => item.estado_pago !== "pagada",
            ).length,
            pendientesRecepcion: compras.filter(
                (item) => item.estado_recepcion === "pendiente",
            ).length,
            saldoPendiente: compras.reduce(
                (acc, item) => acc + Number(item.saldo_pendiente || 0),
                0,
            ),
        }),
        [compras],
    );

    const success = (title, text) => Swal.fire(title, text, "success");
    const avisoEncolado = (title) =>
        Swal.fire({
            icon: "info",
            title,
            text: "Sin conexión: quedó guardado en este equipo y se enviará solo cuando vuelva la conexión.",
        });
    const nombreProveedor = (id) =>
        (proveedores || []).find((p) => String(p.id_proveedor) === String(id))?.nombre;

    const handleCrearCompra = async (payload) => {
        const resultado = await crearCompra.mutateAsync({
            ...payload,
            nombreProveedor: nombreProveedor(payload.id_proveedor),
        });
        if (resultado?._encolado) await avisoEncolado("Compra guardada sin conexión");
        else await success("Compra creada", "La orden fue registrada correctamente.");
    };

    // Una compra creada sin conexión se corrige completa (productos incluidos) en su operación.
    const handleActualizarCompra = async (payload) => {
        const resultado = await actualizarCompra.mutateAsync({
            idCompra: compraEditar.id_compra,
            data: payload,
            compra: compraEditar,
        });
        if (resultado?._encolado) {
            if (!resultado.sinCambios) await avisoEncolado("Cambios guardados sin conexión");
        } else {
            await success("Compra actualizada", "Los datos generales fueron actualizados.");
        }
    };

    /** Cancela el pedido (sin recepción ni pagos). Una compra aún sin sincronizar se descarta. */
    const handleCancelarCompra = async (compra) => {
        if (esIdLocal(compra.id_compra)) {
            const { isConfirmed } = await Swal.fire({
                icon: "warning",
                title: "Descartar la compra",
                text: "Esta compra aún no llega al servidor: se descartará de este equipo y no se enviará.",
                showCancelButton: true,
                confirmButtonText: "Descartar",
                cancelButtonText: "Volver",
                confirmButtonColor: "var(--danger)",
            });
            if (!isConfirmed) return false;
            await descartarOperacion(compra._pendiente?.id_local || compra.id_compra.slice("local:".length));
            return true;
        }
        const { isConfirmed } = await Swal.fire({
            icon: "warning",
            title: `Cancelar la compra #${compra.id_compra}`,
            text: "El pedido quedará cancelado. Solo se puede si no tiene recepción ni pagos.",
            showCancelButton: true,
            confirmButtonText: "Cancelar pedido",
            cancelButtonText: "Volver",
            confirmButtonColor: "var(--danger)",
        });
        if (!isConfirmed) return false;
        const resultado = await actualizarCompra.mutateAsync({
            idCompra: compra.id_compra,
            data: { estado_pedido: "cancelada" },
            compra,
        });
        if (resultado?._encolado) await avisoEncolado("Cancelación guardada sin conexión");
        else await success("Compra cancelada", "El pedido quedó cancelado.");
        return true;
    };

    const handleRecepcion = async (payload) => {
        await recibirCompra.mutateAsync({
            idCompra: compraRecepcion.id_compra,
            data: payload,
        });
        await success("Recepción registrada", "La compra fue recibida correctamente.");
    };

    const handlePago = async (payload) => {
        await registrarPagoCompra.mutateAsync({
            idCompra: compraPago.id_compra,
            data: payload,
        });
        await success("Pago registrado", "El pago quedó guardado.");
    };

    const handleDevolucion = async (payload) => {
        await registrarDevolucionCompra.mutateAsync({
            idCompra: compraDevolucion.id_compra,
            data: payload,
        });
        await success("Devolución registrada", "La devolución quedó guardada.");
    };

    const handleCompensacion = async (payload) => {
        await crearCompensacion.mutateAsync(payload);
        await success("Compensación creada", "La compensación quedó registrada.");
    };

    const handleAbono = async (payload) => {
        await abonarCompensacion.mutateAsync(payload);
        await success("Abono registrado", "La compensación fue abonada.");
    };

    const openCreate = () => {
        setModoForm("create");
        setCompraEditar(null);
        setOpenForm(true);
    };

    const openEdit = (compra) => {
        // Compra aún sin sincronizar: se corrige con el formulario completo.
        setModoForm(esIdLocal(compra.id_compra) ? "pendiente" : "edit");
        setCompraEditar(compra);
        setOpenForm(true);
    };

    const closeForm = () => {
        setOpenForm(false);
        setCompraEditar(null);
    };

    return {
        busqueda, setBusqueda,
        idProveedor, setIdProveedor,
        estadoPago, setEstadoPago,
        estadoRecepcion, setEstadoRecepcion,
        openForm, modoForm, compraEditar,
        compraDetalleId, setCompraDetalleId,
        compraRecepcion, setCompraRecepcion,
        compraPago, setCompraPago,
        compraDevolucion, setCompraDevolucion,
        openCompensacion, setOpenCompensacion,
        compensacionAbono, setCompensacionAbono,
        comprasFiltradas, stats, proveedores, productos, cajas, bolsillos,
        compensacionesPendientes, compraDetalle, alertas: alertasQuery.data || [],
        isLoading: comprasQuery.isLoading,
        error: comprasQuery.error,
        openCreate, openEdit, closeForm,
        handleCrearCompra, handleActualizarCompra, handleCancelarCompra, handleRecepcion,
        handlePago, handleDevolucion, handleCompensacion, handleAbono,
        isCreating: crearCompra.isPending,
        isUpdating: actualizarCompra.isPending,
        isReceiving: recibirCompra.isPending,
        isPaying: registrarPagoCompra.isPending,
        isReturning: registrarDevolucionCompra.isPending,
        isCompensating: crearCompensacion.isPending,
        isAbonando: abonarCompensacion.isPending,
    };
}
