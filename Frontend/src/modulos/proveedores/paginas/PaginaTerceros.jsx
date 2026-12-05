import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import styles from "@/modulos/proveedores/estilos/Proveedores.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import {
    obtenerPagosTerceros,
    obtenerResumenTerceros,
    registrarPagoTercero,
} from "@/modulos/proveedores/servicios/terceros.servicio";
import { revertirMovimiento } from "@/modulos/finanzas/servicios/cajas.servicio";

const LLAVE = ["terceros"];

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

    return (
        <main className={styles.page}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Terceros de Recargas y Chance</h2>
                    <p>El pago se registra cuando el tercero llega a cobrar y sale de la caja correspondiente.</p>
                </div>
                <div className={ui.grupoBotones}>
                    <label className={ui.campo}>
                        Desde
                        <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
                    </label>
                    <label className={ui.campo}>
                        Hasta
                        <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
                    </label>
                    {(desde || hasta) && (
                        <button type="button" className={ui.boton} onClick={() => { setDesde(""); setHasta(""); }}>
                            Quitar fechas
                        </button>
                    )}
                </div>
            </header>
            <p className={ui.ayuda}>
                {desde || hasta
                    ? "Generado, pagado y pendiente corresponden al rango elegido; el saldo de la caja es el actual."
                    : "Sin fechas se muestra todo el historial."}
            </p>

            <section className={styles.grid}>
                {resumen.data?.cajas.map((caja) => (
                    <article key={caja.id_caja} className={styles.card}>
                        <h3>{caja.caja}</h3>
                        <p>Tercero: <b>{caja.tercero_activo?.nombre || "Sin tercero activo"}</b></p>
                        <p>Saldo de la caja: <b>{formatMoney(caja.saldo_caja)}</b></p>
                        <p>Generado: {formatMoney(caja.generado)}</p>
                        <p>Pagado: {formatMoney(caja.pagado)}</p>
                        <p>Pendiente: <b>{formatMoney(caja.pendiente)}</b></p>

                        {caja.tercero_activo ? (
                            <div className={ui.formulario}>
                                <input
                                    type="number"
                                    min="1"
                                    placeholder="Monto a pagar"
                                    value={montos[caja.id_caja] || ""}
                                    onChange={(e) => setMontos((m) => ({ ...m, [caja.id_caja]: e.target.value }))}
                                />
                                <input
                                    type="text"
                                    placeholder="Observaciones (opcional)"
                                    value={notas[caja.id_caja] || ""}
                                    onChange={(e) => setNotas((n) => ({ ...n, [caja.id_caja]: e.target.value }))}
                                />
                                <button
                                    type="button"
                                    className={`${ui.boton} ${ui.primario}`}
                                    disabled={pagar.isPending || !(Number(montos[caja.id_caja]) > 0)}
                                    onClick={() => registrar(caja)}
                                >
                                    Registrar pago
                                </button>
                            </div>
                        ) : (
                            <small>Asigne un tercero en Proveedores (tipo "Tercero de {caja.caja}").</small>
                        )}
                    </article>
                ))}
            </section>

            <section className={styles.section}>
                <h3>Historial de pagos</h3>
                {pagos.isLoading && <Cargando />}
                {pagos.error && <MensajeError msg={pagos.error.message} />}
                {!pagos.isLoading && !pagos.data?.length && <EstadoVacio icono="bx bx-transfer-alt" titulo="Sin pagos en este rango" />}
                <div className={styles.stack}>
                    {pagos.data?.map((p) => (
                        <div key={p.id_movimiento} className={styles.card}>
                            <span>
                                {formatoFechaHora(p.fecha)} · {p.tercero} · <b>{formatMoney(p.monto)}</b>
                                {p.usuario_nombre ? ` · ${p.usuario_nombre}` : ""}
                                {p.observaciones ? ` · ${p.observaciones}` : ""}
                            </span>
                            {esAdmin && (
                                <button
                                    type="button"
                                    className={`${ui.boton} ${ui.pequeno}`}
                                    onClick={() => pedirReversion(p)}
                                    disabled={revertir.isPending}
                                >
                                    <i className="bx bx-undo" aria-hidden="true" />
                                    Revertir
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            </section>
        </main>
    );
}
