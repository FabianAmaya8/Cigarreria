import { useState, useRef } from "react";
import styles from "@/modulos/pos/estilos/PaginaPos.module.scss";

import { POS_CONFIG } from "@/modulos/pos/configuracion/pos.configuracion";
import usePos from "@/modulos/pos/hooks/usePos";
import usePosGlobal from "@/modulos/pos/hooks/usePosGlobal";
import useTecladoPos from "@/modulos/pos/hooks/useTecladoPos";
import { calcularTotales } from "@/modulos/pos/utilidades/totales";

import EncabezadoPos from "@/modulos/pos/componentes/EncabezadoPos";
import PiePos from "@/modulos/pos/componentes/PiePos";

import { CampoEscaner, SelectorAlmacen } from "@/modulos/pos/componentes/CampoEscaner";
import BuscadorProducto from "@/modulos/pos/componentes/BuscadorProducto";
import TicketVenta from "@/modulos/pos/componentes/TicketVenta";

import PanelMesas from "@/modulos/pos/componentes/PanelMesas";
import AccionesMesa from "@/modulos/pos/componentes/AccionesMesa";

import ModalCerrarMesa from "@/modulos/pos/componentes/ModalCerrarMesa";
import ModalDistinto from "@/modulos/pos/componentes/ModalDistinto";
import ModalConsultaProducto from "@/modulos/pos/componentes/ModalConsultaProducto";
import ModalResumenVenta from "@/modulos/pos/componentes/ModalResumenVenta";
import { avisoStockMinimo } from "@/modulos/pos/utilidades/stockMinimo";
import { useCrearUsuario } from "@/modulos/usuarios/hooks/useUsuarios";
import { confirmar, errorGrave, notificar } from "@/compartido/utilidades/notificaciones";

export default function PaginaPos() { 
    // 🔥 DATOS GLOBALES (UNA SOLA VEZ)
    const {
        productos,
        productosDetalle,
        productosLoading,
        productosError,
        usuarios,
    } = usePosGlobal();
    const crearCliente = useCrearUsuario();

    // POS (SOLO MESA ACTIVA)
    const {
        mesaActiva,
        mesas,
        mesa,
        cambiarMesa,
        crearMesa,
        agregarProducto,
        editarProducto,
        agregarDistinto,
        editarDistinto,
        cerrarMesa,
        metodosPagoQuery,
        formatearPrecio,
    } = usePos();

    // REFS MODALES
    const confirmarCerrarMesaRef = useRef(null);
    const confirmarDistintoRef = useRef(null);
    const scanInputRef = useRef(null);

    // ESTADOS UI
    const [almacen, setAlmacen] = useState(2);
    const [openCerrarMesa, setOpenCerrarMesa] = useState(false);
    const [tipoCierre, setTipoCierre] = useState("venta");
    const [openDistinto, setOpenDistinto] = useState(false);
    const [tipoDistinto, setTipoDistinto] = useState("recarga");
    const [openProducto, setOpenProducto] = useState(false);
    // Resumen del último cierre (decisión C5): { resultado, pagos, cliente }.
    const [resumen, setResumen] = useState(null);
    const mesasIds = mesas.map(m => m.id_mesa);
    const indexActual = mesasIds.indexOf(mesaActiva);
    const focusScanner = () => {
        scanInputRef.current?.focus();
    };

    // Agrega (por código o por presentación) y avisa si el producto queda en su stock mínimo (A7).
    const agregarConAviso = async (entrada, cantidad, idAlmacen) => {
        const mesaActualizada = await agregarProducto(entrada, cantidad, idAlmacen);
        if (!mesaActualizada) return;
        const item =
            typeof entrada === "object"
                ? productos.find((p) => p.id_presentacion === entrada.id_presentacion)
                : productos.find((p) => p.codigo_barras === String(entrada).trim());
        const producto = productosDetalle.find((p) => p.id_producto === item?.id_producto);
        const aviso = avisoStockMinimo(producto, mesaActualizada);
        if (aviso) notificar(aviso, "warning");
    };

    // Descartar mesa (C2): borra la mesa abierta sin registrar venta ni deuda.
    const descartarMesa = async () => {
        const seguro = await confirmar({
            titulo: `¿Descartar la mesa ${mesaActiva}?`,
            texto: "Se borran sus productos y conceptos. No se registra venta, deuda ni movimiento de inventario.",
            textoConfirmar: "Descartar",
            peligroso: true,
        });
        if (!seguro) return;
        try {
            await cerrarMesa({ tipo: "cancelada" });
            notificar("Mesa descartada");
        } catch (error) {
            errorGrave("No se pudo descartar la mesa", error);
        }
        focusScanner();
    };

    // TECLADO POS
    useTecladoPos({
        onMesaRapida: () => cambiarMesa(POS_CONFIG.MESA_RAPIDA_ID),
        onMesaNueva: () => crearMesa(),
        onMesaAnterior: () => {
            if (indexActual === -1) return;
            const nuevoIndex =
                indexActual === 0
                    ? mesasIds.length - 1
                    : indexActual - 1;
            cambiarMesa(mesasIds[nuevoIndex]);
        },
        onMesaSiguiente: () => {
            if (indexActual === -1) return;
            const nuevoIndex =
                indexActual === mesasIds.length - 1
                    ? 0
                    : indexActual + 1;
            cambiarMesa(mesasIds[nuevoIndex]);
        },
        onAbrirProducto: () => setOpenProducto(true),
        onAbrirRecarga: () => {
            setTipoDistinto("recarga");
            setOpenDistinto(true);
        },
        onAbrirChance: () => {
            setTipoDistinto("chance");
            setOpenDistinto(true);
        },
        onCerrarVenta: () => {
            setTipoCierre("venta");
            setOpenCerrarMesa(true);
        },
        onCerrarDeuda: () => {
            setTipoCierre("deuda");
            setOpenCerrarMesa(true);
        },
        onCerrarModal: () => {
            setOpenCerrarMesa(false);
            setOpenDistinto(false);
            setOpenProducto(false);

            focusScanner();
        },
        onConfirmarModal: () => {
            if (openCerrarMesa) {
                confirmarCerrarMesaRef.current?.confirmar();
            }
            if (openDistinto) {
                confirmarDistintoRef.current?.confirmar?.();
            }
        },
        onFocusEscaner: () => focusScanner(),
        onCambioAlmacen: () => setAlmacen(almacen === 1 ? 2 : 1),
        // Con el resumen abierto, las teclas no abren otras ventanas detrás.
        activo: !resumen,
    });
    // MESAS (SIN MESA 100)
    const mesasFiltradas = mesas.filter(m => m.id_mesa !== POS_CONFIG.MESA_RAPIDA_ID);

    // TOTALES
    const {
        productos: totalProductos,
        recargas: totalRecargas,
        chance: totalChance,
        adicionales: totalAdicionales,
        total,
        cantidadItems,
    } = calcularTotales(mesa);

    return (
        <div className={styles.pos}>

            {/* HEADER */}
            <EncabezadoPos
                mesaActiva={mesaActiva}
                estadoMesa={mesa?.estado}
            />

            {/* MAIN */}
            <main className={styles.main}>

                <section className={styles.productos}>
                    <div className={styles.sectionEscanner}>
                        <CampoEscaner
                            ref={scanInputRef}
                            agregarProducto={agregarConAviso}
                            almacen={almacen}
                        />

                        <BuscadorProducto
                            agregarProducto={agregarConAviso}
                            almacen={almacen}
                            productos={productos}
                            isLoading={productosLoading}
                            isError={productosError}
                        />

                        <SelectorAlmacen
                            almacen={almacen}
                            setAlmacen={setAlmacen}
                        />
                    </div>

                    <TicketVenta
                        productos={mesa?.productos}
                        recargas={mesa?.recargas}
                        chance={mesa?.chance}
                        adicionales={mesa?.adicionales}
                        onEditarProducto={editarProducto}
                        onEditarDistinto={editarDistinto}
                        formatearPrecio={formatearPrecio}
                    />
                </section>

                <section className={styles.acciones}>
                    <PanelMesas
                        mesas={mesasFiltradas}
                        mesaActiva={mesaActiva}
                        cambiarMesa={cambiarMesa}
                        onNuevaMesa={crearMesa}
                    />

                    <AccionesMesa
                        onCerrarVenta={() => {
                            setTipoCierre("venta");
                            setOpenCerrarMesa(true);
                        }}
                        onCerrarDeuda={() => {
                            setTipoCierre("deuda");
                            setOpenCerrarMesa(true);
                        }}
                        onRecarga={() => {
                            setTipoDistinto("recarga");
                            setOpenDistinto(true);
                        }}
                        onChance={() => {
                            setTipoDistinto("chance");
                            setOpenDistinto(true);
                        }}
                        onAdicional={() => {
                            setTipoDistinto("adicional");
                            setOpenDistinto(true);
                        }}
                        onConsultarProducto={() => setOpenProducto(true)}
                        onDescartarMesa={descartarMesa}
                    />
                </section>
            </main>

            {/* FOOTER */}
            <PiePos
                total={formatearPrecio(total)}
                cantidadItems={cantidadItems}
                productos={formatearPrecio(totalProductos)}
                recargas={formatearPrecio(totalRecargas)}
                chance={formatearPrecio(totalChance)}
                adicionales={formatearPrecio(totalAdicionales)}
            />

            {/* MODALES */}
            <ModalCerrarMesa
                ref={confirmarCerrarMesaRef}
                open={openCerrarMesa}
                tipo={tipoCierre}
                total={mesa?.total || 0}
                onClose={() => setOpenCerrarMesa(false)}
                onConfirm={async (payload) => {
                    try {
                        const resultado = await cerrarMesa(payload);
                        setOpenCerrarMesa(false);
                        const cliente = usuarios.find((u) => u.id_usuario === payload.id_usuario_deuda);
                        setResumen({ resultado, pagos: payload.pagos || [], cliente: cliente?.nombre || cliente?.usuario });
                    } catch (error) {
                        errorGrave("No se pudo cerrar la mesa", error);
                    }
                }}
                formatearPrecio={formatearPrecio}
                metodosPago={metodosPagoQuery}
                usuarios={usuarios}
                alCrearCliente={(usuario) => crearCliente.mutateAsync({ nombre: usuario, usuario })}
            />

            {resumen && (
                <ModalResumenVenta
                    resultado={resumen.resultado}
                    pagos={resumen.pagos}
                    metodosPago={metodosPagoQuery}
                    cliente={resumen.cliente}
                    alCerrar={() => {
                        setResumen(null);
                        focusScanner();
                    }}
                />
            )}

            <ModalDistinto
                ref={confirmarDistintoRef}
                open={openDistinto}
                tipo={tipoDistinto}
                onClose={() => setOpenDistinto(false)}
                onConfirm={(valor, descripcion) => {
                    agregarDistinto(tipoDistinto, valor, descripcion);
                    setOpenDistinto(false);
                }}
            />

            <ModalConsultaProducto
                open={openProducto}
                productos={productos}
                onClose={() => setOpenProducto(false)}
                formatearPrecio={formatearPrecio}
            />
        </div>
    );
}
