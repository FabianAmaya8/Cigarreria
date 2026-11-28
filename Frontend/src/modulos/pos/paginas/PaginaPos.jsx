import { useState, useRef } from "react";
import Swal from "sweetalert2";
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

export default function PaginaPos() { 
    // 🔥 DATOS GLOBALES (UNA SOLA VEZ)
    const {
        productos,
        productosLoading,
        productosError,
        usuarios,
    } = usePosGlobal();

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
    const mesasIds = mesas.map(m => m.id_mesa);
    const indexActual = mesasIds.indexOf(mesaActiva);
    const focusScanner = () => {
        scanInputRef.current?.focus();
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
                            agregarProducto={agregarProducto}
                            almacen={almacen}
                        />

                        <BuscadorProducto
                            agregarProducto={agregarProducto}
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
                        if (resultado?.tipo === "venta" && Number(resultado.vueltas) > 0) {
                            Swal.fire({
                                icon: "success",
                                title: "Venta registrada",
                                html: `Recibido: <b>${formatearPrecio(resultado.total_recibido)}</b><br>Vueltas en efectivo: <b>${formatearPrecio(resultado.vueltas)}</b>`,
                            });
                        }
                    } catch (error) {
                        Swal.fire({
                            icon: "error",
                            title: "No se pudo cerrar la mesa",
                            text: error?.message || "Error al cerrar la mesa",
                        });
                    }
                }}
                formatearPrecio={formatearPrecio}
                metodosPago={metodosPagoQuery}
                usuarios={usuarios}
            />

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
