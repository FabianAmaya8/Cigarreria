import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Swal from "sweetalert2";
import stylesDeuda from "@/modulos/deudas/estilos/Deudas.module.scss";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { fetchMetodosPago } from "@/modulos/pos/servicios/pos.servicio";
import useAbonarDeuda from "@/modulos/deudas/hooks/useAbonarDeuda";

const nuevoPago = (idMetodo = "", monto = "") => ({ clave: crypto.randomUUID(), id_metodo: idMetodo, monto });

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
    const abonar = useAbonarDeuda(deuda.id_deuda);
    const saldo = Number(deuda.saldo || 0);

    const [pagos, setPagos] = useState([nuevoPago()]);
    const [observaciones, setObservaciones] = useState("");

    useEffect(() => {
        if (metodos.length && !pagos[0].id_metodo) {
            setPagos([nuevoPago(metodos[0].id_metodo, saldo)]);
        }
    }, [metodos]); // eslint-disable-line react-hooks/exhaustive-deps

    const entregado = pagos.reduce((acc, p) => acc + Number(p.monto || 0), 0);
    const valido = entregado > 0 && pagos.every((p) => p.id_metodo && Number(p.monto) > 0);

    const actualizar = (clave, campo, valor) =>
        setPagos((lista) => lista.map((p) => (p.clave === clave ? { ...p, [campo]: valor } : p)));

    const registrar = async () => {
        if (!valido) return;
        try {
            const resultado = await abonar.mutateAsync({
                pagos: pagos.map((p) => ({ id_metodo: Number(p.id_metodo), monto: Number(p.monto) })),
                observaciones,
                clave_operacion: crypto.randomUUID(),
            });
            Swal.fire({
                icon: "success",
                title: "Abono registrado",
                html:
                    `Aplicado: <b>${formatMoney(resultado.monto_pagado)}</b><br>` +
                    `Saldo restante: <b>${formatMoney(resultado.saldo_restante)}</b>` +
                    (Number(resultado.vueltas) > 0 ? `<br>Vueltas en efectivo: <b>${formatMoney(resultado.vueltas)}</b>` : ""),
            });
            setPagos([nuevoPago(metodos[0]?.id_metodo || "", "")]);
            setObservaciones("");
        } catch (error) {
            Swal.fire({ icon: "error", title: "No se pudo registrar el abono", text: error?.message });
        }
    };

    return (
        <section className={stylesDeuda.Abono}>
            <h3>Registrar abono</h3>

            {pagos.map((p) => (
                <div key={p.clave} className={stylesDeuda.FilaAbono}>
                    <select value={p.id_metodo} onChange={(e) => actualizar(p.clave, "id_metodo", e.target.value)}>
                        {metodos.map((m) => (
                            <option key={m.id_metodo} value={m.id_metodo}>{m.nombre}</option>
                        ))}
                    </select>
                    <input
                        type="number"
                        min={1}
                        placeholder="Monto entregado"
                        value={p.monto}
                        onChange={(e) => actualizar(p.clave, "monto", e.target.value)}
                    />
                    {pagos.length > 1 && (
                        <button type="button" onClick={() => setPagos((l) => l.filter((x) => x.clave !== p.clave))}>
                            <i className="bx bx-trash"></i>
                        </button>
                    )}
                </div>
            ))}

            <button type="button" onClick={() => setPagos((l) => [...l, nuevoPago(metodos[0]?.id_metodo || "", "")])}>
                <i className="bx bx-plus"></i> Otro método
            </button>

            <input
                type="text"
                placeholder="Observaciones (opcional)"
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
            />

            <p>
                Entregado: <b>{formatMoney(entregado)}</b>
                {entregado > saldo && <> · Vueltas estimadas: <b>{formatMoney(entregado - saldo)}</b></>}
            </p>

            <button className={stylesDeuda.Boton} disabled={!valido || abonar.isPending} onClick={registrar}>
                <i className="bx bx-money"></i> {abonar.isPending ? "Registrando..." : "Registrar abono"}
            </button>
        </section>
    );
}
