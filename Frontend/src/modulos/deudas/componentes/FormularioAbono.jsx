import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Swal from "sweetalert2";
import ui from "@/compartido/ui/controles.module.scss";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { fetchMetodosPago } from "@/modulos/pos/servicios/pos.servicio";
import styles from "@/modulos/deudas/estilos/Deudas.module.scss";
import useAbonarDeuda from "@/modulos/deudas/hooks/useAbonarDeuda";
import { claveOperacion } from "@/modulos/deudas/utilidades/deudas";

const nuevoPago = (idMetodo = "", monto = "") => ({ clave: claveOperacion(), id_metodo: idMetodo, monto });

/**
 * Abono a una deuda: se registra lo que entrega la persona (uno o varios
 * métodos). El backend aplica como máximo el saldo y calcula las vueltas.
 */
export default function FormularioAbono({ deuda }) {
    const { data: metodos = [] } = useQuery({
        queryKey: llaves.pos.metodosPago,
        queryFn: fetchMetodosPago,
        staleTime: Infinity,
    });
    const activos = metodos.filter((m) => m.activo !== false);
    const abonar = useAbonarDeuda(deuda.id_deuda);
    const saldo = Number(deuda.saldo || 0);

    const [pagos, setPagos] = useState([nuevoPago()]);
    const [observaciones, setObservaciones] = useState("");

    useEffect(() => {
        if (activos.length && !pagos[0].id_metodo) {
            setPagos([nuevoPago(activos[0].id_metodo, saldo)]);
        }
    }, [activos.length]); // eslint-disable-line react-hooks/exhaustive-deps

    const entregado = pagos.reduce((acc, p) => acc + Number(p.monto || 0), 0);
    const aplicado = Math.min(entregado, saldo);
    const valido = entregado > 0 && pagos.every((p) => p.id_metodo && Number(p.monto) > 0);

    const actualizar = (clave, campo, valor) =>
        setPagos((lista) => lista.map((p) => (p.clave === clave ? { ...p, [campo]: valor } : p)));

    /** Atajo de monto: deja un solo método con ese monto. */
    const usarMonto = (monto) => setPagos((lista) => [{ ...lista[0], monto: String(Math.round(monto)) }]);

    const registrar = async (evento) => {
        evento.preventDefault();
        if (!valido || abonar.isPending) return;
        try {
            const resultado = await abonar.mutateAsync({
                pagos: pagos.map((p) => ({ id_metodo: Number(p.id_metodo), monto: Number(p.monto) })),
                observaciones,
                clave_operacion: claveOperacion(),
            });
            Swal.fire({
                icon: "success",
                title: Number(resultado.saldo_restante) > 0 ? "Abono registrado" : "¡Deuda pagada!",
                html:
                    `Aplicado: <b>${formatMoney(resultado.monto_pagado)}</b><br>` +
                    `Saldo restante: <b>${formatMoney(resultado.saldo_restante)}</b>` +
                    (Number(resultado.vueltas) > 0 ? `<br>Vueltas en efectivo: <b>${formatMoney(resultado.vueltas)}</b>` : ""),
            });
            setPagos([nuevoPago(activos[0]?.id_metodo || "", "")]);
            setObservaciones("");
        } catch (error) {
            Swal.fire({ icon: "error", title: "No se pudo registrar el abono", text: error?.message });
        }
    };

    return (
        <form className={`${styles.bloque} ${styles.abono}`} onSubmit={registrar}>
            <h3>
                Registrar abono <small>Debe {formatMoney(saldo)}</small>
            </h3>

            <div className={styles.atajos}>
                <button type="button" onClick={() => usarMonto(saldo)}>
                    Todo ({formatMoney(saldo)})
                </button>
                {saldo >= 2000 && (
                    <button type="button" onClick={() => usarMonto(saldo / 2)}>
                        Mitad
                    </button>
                )}
                {[10000, 20000, 50000].filter((m) => m < saldo).map((m) => (
                    <button key={m} type="button" onClick={() => usarMonto(m)}>
                        {formatMoney(m)}
                    </button>
                ))}
            </div>

            {pagos.map((p) => (
                <div key={p.clave} className={styles.filaPago}>
                    <select value={p.id_metodo} onChange={(e) => actualizar(p.clave, "id_metodo", e.target.value)} aria-label="Método de pago">
                        {activos.map((m) => (
                            <option key={m.id_metodo} value={m.id_metodo}>
                                {m.nombre}
                            </option>
                        ))}
                    </select>
                    <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        placeholder="Monto entregado"
                        value={p.monto}
                        onChange={(e) => actualizar(p.clave, "monto", e.target.value)}
                        aria-label="Monto entregado"
                    />
                    {pagos.length > 1 ? (
                        <button
                            type="button"
                            className={styles.quitarPago}
                            onClick={() => setPagos((l) => l.filter((x) => x.clave !== p.clave))}
                            aria-label="Quitar método"
                        >
                            <i className="bx bx-trash" aria-hidden="true" />
                        </button>
                    ) : (
                        <span />
                    )}
                </div>
            ))}

            <button type="button" className={styles.otroMetodo} onClick={() => setPagos((l) => [...l, nuevoPago(activos[0]?.id_metodo || "", "")])}>
                <i className="bx bx-plus" aria-hidden="true" /> Pagar con otro método también
            </button>

            <label className={ui.campo}>
                Observaciones
                <input type="text" placeholder="Opcional" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} maxLength={255} />
            </label>

            <dl className={styles.calculo}>
                <div>
                    <dt>Entregado</dt>
                    <dd>{formatMoney(entregado)}</dd>
                </div>
                <div>
                    <dt>Se abona</dt>
                    <dd>{formatMoney(aplicado)}</dd>
                </div>
                {entregado > saldo && (
                    <div>
                        <dt>Vueltas estimadas</dt>
                        <dd>{formatMoney(entregado - saldo)}</dd>
                    </div>
                )}
                <div>
                    <dt>Queda debiendo</dt>
                    <dd>{formatMoney(Math.max(0, saldo - aplicado))}</dd>
                </div>
            </dl>

            <button type="submit" className={`${ui.boton} ${ui.primario} ${styles.botonAbonar}`} disabled={!valido || abonar.isPending}>
                <i className="bx bx-money" aria-hidden="true" /> {abonar.isPending ? "Registrando..." : `Registrar abono de ${formatMoney(aplicado)}`}
            </button>
        </form>
    );
}
