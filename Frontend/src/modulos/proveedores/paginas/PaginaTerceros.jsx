import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import styles from "@/modulos/proveedores/estilos/Proveedores.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import {
    obtenerPagosTerceros,
    obtenerResumenTerceros,
    registrarPagoTercero,
} from "@/modulos/proveedores/servicios/terceros.servicio";

const LLAVE = ["terceros"];

/**
 * Terceros de Recargas y Chance (REGLAS.md §10): lo generado, lo pagado y
 * lo pendiente, y el registro de pagos cuando el tercero llega a cobrar.
 * Los terceros se crean en Proveedores con el tipo "Tercero de ...".
 */
export default function PaginaTerceros() {
    const queryClient = useQueryClient();
    const resumen = useQuery({ queryKey: [...LLAVE, "resumen"], queryFn: () => obtenerResumenTerceros() });
    const pagos = useQuery({ queryKey: [...LLAVE, "pagos"], queryFn: () => obtenerPagosTerceros() });
    const [montos, setMontos] = useState({});
    const [notas, setNotas] = useState({});

    const pagar = useMutation({
        mutationFn: registrarPagoTercero,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: LLAVE });
            queryClient.invalidateQueries({ queryKey: ["cierre-dia"] });
        },
    });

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
            Swal.fire({ icon: "success", title: "Pago registrado", timer: 1800, showConfirmButton: false });
        } catch (error) {
            Swal.fire({ icon: "error", title: "No se pudo registrar el pago", text: error?.message });
        }
    }

    if (resumen.isLoading) return <Cargando />;
    if (resumen.error) return <MensajeError msg="Error al cargar los terceros" errorCode={resumen.error} />;

    return (
        <main className={styles.page}>
            <header>
                <h2>Terceros de Recargas y Chance</h2>
                <p>El pago se registra cuando el tercero llega a cobrar y sale de la caja correspondiente.</p>
            </header>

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
                            <div>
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

            <section>
                <h3>Historial de pagos</h3>
                {pagos.isLoading && <Cargando />}
                {!pagos.isLoading && !pagos.data?.length && <p>Sin pagos registrados.</p>}
                {pagos.data?.map((p) => (
                    <p key={p.id_movimiento}>
                        {formatoFechaHora(p.fecha)} · {p.tercero} · <b>{formatMoney(p.monto)}</b>
                        {p.usuario_nombre ? ` · ${p.usuario_nombre}` : ""}
                        {p.observaciones ? ` · ${p.observaciones}` : ""}
                    </p>
                ))}
            </section>
        </main>
    );
}
