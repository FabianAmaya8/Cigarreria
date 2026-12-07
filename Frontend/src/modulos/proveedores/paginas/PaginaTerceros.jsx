import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import styles from "@/modulos/proveedores/estilos/Terceros.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import BarraFiltros from "@/compartido/ui/BarraFiltros";
import { AvatarUsuario, PersonaEnLinea } from "@/compartido/ui/Avatar";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha, formatoHora } from "@/compartido/utilidades/fechas";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import {
    obtenerPagosTerceros,
    obtenerResumenTerceros,
    registrarPagoTercero,
} from "@/modulos/proveedores/servicios/terceros.servicio";
import { revertirMovimiento } from "@/modulos/finanzas/servicios/cajas.servicio";

const LLAVE = ["terceros"];

/** Identidad visual de cada caja: Recargas en azul, Chance en rojo. */
function estiloCaja(nombre = "") {
    return nombre.toLowerCase().includes("recarga")
        ? { tono: "azul", icono: "bx bx-mobile-alt" }
        : { tono: "rojo", icono: "bx bx-dice-5" };
}

/**
 * Terceros de Recargas y Chance (REGLAS.md §10, decisión D7): lo generado, lo pagado y
 * lo pendiente en el rango de fechas elegido, el registro de pagos cuando el tercero
 * llega a cobrar y, para el administrador, la reversión de un pago.
 * Los terceros se crean en Proveedores con el tipo "Tercero de ...".
 */
export default function PaginaTerceros() {
    const queryClient = useQueryClient();
    const { user } = useSesion();
    const esAdmin = user?.rol === 1;

    const [desde, setDesde] = useState("");
    const [hasta, setHasta] = useState("");
    const rango = { desde, hasta };

    const resumen = useQuery({ queryKey: [...LLAVE, "resumen", desde, hasta], queryFn: () => obtenerResumenTerceros(rango) });
    const pagos = useQuery({ queryKey: [...LLAVE, "pagos", desde, hasta], queryFn: () => obtenerPagosTerceros(rango) });
    const [montos, setMontos] = useState({});
    const [notas, setNotas] = useState({});

    const refrescar = () => {
        queryClient.invalidateQueries({ queryKey: LLAVE });
        queryClient.invalidateQueries({ queryKey: ["cierre-dia"] });
    };
    const pagar = useMutation({ mutationFn: registrarPagoTercero, onSuccess: refrescar });
    const revertir = useMutation({ mutationFn: ({ id, motivo }) => revertirMovimiento(id, motivo), onSuccess: refrescar });

    async function registrar(caja) {
        const monto = Number(montos[caja.id_caja] || 0);
        if (!caja.tercero_activo || monto <= 0) return;
        try {
            await pagar.mutateAsync({
                id_proveedor: caja.tercero_activo.id_proveedor,
                monto,
                observaciones: notas[caja.id_caja] || null,
                clave_operacion: crypto.randomUUID(),
            });
            setMontos((m) => ({ ...m, [caja.id_caja]: "" }));
            setNotas((n) => ({ ...n, [caja.id_caja]: "" }));
            notificar("Pago registrado");
        } catch (error) {
            errorGrave("No se pudo registrar el pago", error);
        }
    }

    async function pedirReversion(pago) {
        const { value: motivo, isConfirmed } = await Swal.fire({
            icon: "warning",
            title: "Revertir pago al tercero",
            html: `Se devuelven <b>${formatMoney(pago.monto)}</b> a la caja. Queda registrado el pago original y su reversión.`,
            input: "text",
            inputLabel: "Motivo (obligatorio)",
            inputValidator: (valor) => (!valor || valor.trim().length < 3 ? "Escribe el motivo (mínimo 3 caracteres)" : undefined),
            showCancelButton: true,
            confirmButtonText: "Revertir",
            cancelButtonText: "Cancelar",
            confirmButtonColor: "var(--danger)",
            reverseButtons: true,
        });
        if (!isConfirmed) return;
        try {
            await revertir.mutateAsync({ id: pago.id_movimiento, motivo: motivo.trim() });
            notificar("Pago revertido");
        } catch (error) {
            errorGrave("No se pudo revertir el pago", error);
        }
    }

    if (resumen.isLoading) return <Cargando />;
    if (resumen.error) return <MensajeError msg={resumen.error.message || "Error al cargar los terceros"} />;

    const cajas = resumen.data?.cajas || [];
    const nombreCaja = Object.fromEntries(cajas.map((c) => [c.id_caja, c.caja]));
    const totalPendiente = cajas.reduce((suma, c) => suma + Number(c.pendiente || 0), 0);
    const totalPagos = (pagos.data || []).reduce((suma, p) => suma + Number(p.monto || 0), 0);
    const filtrosActivos = [desde, hasta].filter(Boolean).length;

    return (
        <main className={styles.pagina}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Terceros de Recargas y Chance</h2>
                    <p>El pago se registra cuando el tercero llega a cobrar y sale de la caja correspondiente.</p>
                </div>
                {totalPendiente > 0 && (
                    <div className={styles.totalPendiente}>
                        <span>Pendiente por pagar</span>
                        <strong>{formatMoney(totalPendiente)}</strong>
                    </div>
                )}
            </header>

            <BarraFiltros activos={filtrosActivos} alLimpiar={() => { setDesde(""); setHasta(""); }}>
                <input type="date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} aria-label="Desde" title="Desde" />
                <input type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" title="Hasta" />
                <span className={styles.ayudaRango}>
                    <i className="bx bx-info-circle" aria-hidden="true" />
                    {desde || hasta ? "Cifras del rango elegido; el saldo de la caja es el actual." : "Sin fechas: todo el historial."}
                </span>
            </BarraFiltros>

            <section className={styles.cajas}>
                {cajas.map((caja) => {
                    const { tono, icono } = estiloCaja(caja.caja);
                    const generado = Number(caja.generado || 0);
                    const pagado = Number(caja.pagado || 0);
                    const pendiente = Number(caja.pendiente || 0);
                    const avance = generado > 0 ? Math.min(100, Math.round((pagado / generado) * 100)) : 0;
                    const monto = montos[caja.id_caja] || "";
                    return (
                        <article key={caja.id_caja} className={`${styles.caja} ${styles[tono]}`}>
                            <header className={styles.cajaCabecera}>
                                <span className={styles.cajaIcono}>
                                    <i className={icono} aria-hidden="true" />
                                </span>
                                <div>
                                    <h3>{caja.caja}</h3>
                                    {caja.tercero_activo ? (
                                        <span className={styles.tercero}>
                                            <AvatarUsuario nombre={caja.tercero_activo.nombre} tamano="sm" />
                                            {caja.tercero_activo.nombre}
                                        </span>
                                    ) : (
                                        <span className={styles.sinTercero}>Sin tercero activo</span>
                                    )}
                                </div>
                                <div className={styles.saldo}>
                                    <span>Saldo de la caja</span>
                                    <strong>{formatMoney(caja.saldo_caja)}</strong>
                                </div>
                            </header>

                            <div className={styles.cifras}>
                                <div>
                                    <span>Generado</span>
                                    <strong>{formatMoney(generado)}</strong>
                                </div>
                                <div>
                                    <span>Pagado</span>
                                    <strong className={styles.pagado}>{formatMoney(pagado)}</strong>
                                </div>
                                <div>
                                    <span>Pendiente</span>
                                    <strong className={pendiente > 0 ? styles.pendiente : ""}>{formatMoney(pendiente)}</strong>
                                </div>
                            </div>

                            <div className={styles.progreso} title={`${avance} % pagado`}>
                                <div className={styles.pista}>
                                    <span style={{ width: `${avance}%` }} />
                                </div>
                                <small>{generado > 0 ? `${avance} % pagado` : "Sin ventas en el rango"}</small>
                            </div>

                            {caja.tercero_activo ? (
                                <form
                                    className={styles.formularioPago}
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        registrar(caja);
                                    }}
                                >
                                    <label className={styles.campoMonto}>
                                        <span>$</span>
                                        <input
                                            type="number"
                                            min="1"
                                            inputMode="numeric"
                                            placeholder="Monto a pagar"
                                            aria-label={`Monto a pagar a ${caja.tercero_activo.nombre}`}
                                            value={monto}
                                            onChange={(e) => setMontos((m) => ({ ...m, [caja.id_caja]: e.target.value }))}
                                        />
                                    </label>
                                    {pendiente > 0 && (
                                        <button
                                            type="button"
                                            className={styles.atajo}
                                            onClick={() => setMontos((m) => ({ ...m, [caja.id_caja]: String(pendiente) }))}
                                        >
                                            Todo lo pendiente
                                        </button>
                                    )}
                                    <input
                                        type="text"
                                        className={styles.notas}
                                        placeholder="Observaciones (opcional)"
                                        value={notas[caja.id_caja] || ""}
                                        onChange={(e) => setNotas((n) => ({ ...n, [caja.id_caja]: e.target.value }))}
                                    />
                                    <button
                                        type="submit"
                                        className={`${ui.boton} ${ui.primario} ${styles.botonPagar}`}
                                        disabled={pagar.isPending || !(Number(monto) > 0)}
                                    >
                                        <i className="bx bx-send" aria-hidden="true" />
                                        Registrar pago
                                    </button>
                                </form>
                            ) : (
                                <p className={styles.aviso}>
                                    <i className="bx bx-error-circle" aria-hidden="true" />
                                    Asigne un tercero en Proveedores (tipo "Tercero de {caja.caja}").
                                </p>
                            )}
                        </article>
                    );
                })}
            </section>

            <section className={styles.historial}>
                <header className={styles.historialCabecera}>
                    <div className={styles.historialTitulo}>
                        <span className={styles.historialIcono}>
                            <i className="bx bx-history" aria-hidden="true" />
                        </span>
                        <h3>Historial de pagos</h3>
                        {pagos.data?.length > 0 && <span className={styles.contador}>{pagos.data.length}</span>}
                    </div>
                    {totalPagos > 0 && (
                        <span className={styles.totalHistorial}>
                            Total pagado <strong>{formatMoney(totalPagos)}</strong>
                        </span>
                    )}
                </header>

                {pagos.isLoading && <Cargando />}
                {pagos.error && <MensajeError msg={pagos.error.message} />}
                {!pagos.isLoading && !pagos.error && !pagos.data?.length && (
                    <EstadoVacio icono="bx bx-transfer-alt" titulo="Sin pagos en este rango" />
                )}

                {pagos.data?.length > 0 && (
                    <ul className={styles.listaPagos}>
                        {pagos.data.map((p) => {
                            const { tono, icono } = estiloCaja(nombreCaja[p.id_caja]);
                            return (
                                <li key={p.id_movimiento} className={styles.pago}>
                                    <span className={`${styles.pagoIcono} ${styles[tono]}`} title={nombreCaja[p.id_caja]}>
                                        <i className={icono} aria-hidden="true" />
                                    </span>
                                    <div className={styles.pagoInfo}>
                                        <strong>{p.tercero || "Tercero"}</strong>
                                        <small>
                                            {nombreCaja[p.id_caja] || "Caja"} · {formatoFecha(p.fecha)} {formatoHora(p.fecha)}
                                        </small>
                                        {p.observaciones && <small className={styles.observacion}>{p.observaciones}</small>}
                                    </div>
                                    <div className={styles.pagoUsuario}>
                                        <PersonaEnLinea src={p.imgUsuario} nombre={p.usuario_nombre} detalle="Registró" />
                                    </div>
                                    <strong className={styles.pagoMonto}>− {formatMoney(p.monto)}</strong>
                                    {esAdmin && (
                                        <button
                                            type="button"
                                            className={`${ui.boton} ${ui.pequeno} ${styles.pagoAccion}`}
                                            onClick={() => pedirReversion(p)}
                                            disabled={revertir.isPending}
                                        >
                                            <i className="bx bx-undo" aria-hidden="true" />
                                            Revertir
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </main>
    );
}
