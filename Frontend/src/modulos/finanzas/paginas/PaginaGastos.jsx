import { useState } from "react";
import Swal from "sweetalert2";
import styles from "@/modulos/finanzas/estilos/Finanzas.module.scss";
import tabla from "@/compartido/ui/Tabla.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFechaHora, hoyNegocioISO } from "@/compartido/utilidades/fechas";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import ModalGasto from "@/modulos/finanzas/componentes/ModalGasto";
import { useGastos, useOperacionesGastos } from "@/modulos/finanzas/hooks/useGastos";

/**
 * Gastos pagados con dinero de la caja Principal (REGLAS §8.9). Los registra el
 * personal; solo el administrador los anula (el dinero vuelve a Principal con un
 * movimiento inverso y el gasto queda como anulado).
 */
export default function PaginaGastos() {
    const { user } = useSesion();
    const esAdmin = user?.rol === 1;
    const [desde, setDesde] = useState(hoyNegocioISO());
    const [hasta, setHasta] = useState(hoyNegocioISO());
    const [buscar, setBuscar] = useState("");
    const [estado, setEstado] = useState("");
    const [registrando, setRegistrando] = useState(false);

    const filtros = { desde, hasta, buscar: buscar.trim() || undefined, estado: estado || undefined, limite: 200 };
    const { data, isLoading, error } = useGastos(filtros);
    const { anular } = useOperacionesGastos();
    const gastos = data?.items || [];

    const pedirAnulacion = async (gasto) => {
        const { value: motivo, isConfirmed } = await Swal.fire({
            icon: "warning",
            title: "Anular gasto",
            html: `<b>${formatMoney(gasto.monto)}</b> vuelven a la caja Principal. El gasto queda registrado como anulado.`,
            input: "text",
            inputLabel: "Motivo (obligatorio)",
            inputValidator: (valor) => (!valor || valor.trim().length < 3 ? "Escribe el motivo (mínimo 3 caracteres)" : undefined),
            showCancelButton: true,
            confirmButtonText: "Anular",
            cancelButtonText: "Cancelar",
            confirmButtonColor: "var(--danger)",
            reverseButtons: true,
        });
        if (!isConfirmed) return;
        try {
            await anular({ id: gasto.id_gasto, motivo: motivo.trim() });
            notificar("Gasto anulado");
        } catch (fallo) {
            errorGrave("No se pudo anular el gasto", fallo);
        }
    };

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Gastos</h2>
                    <p>Dinero que sale de la caja Principal para gastos del día: almuerzo, empanadas, sándwiches…</p>
                </div>
                <div className={ui.grupoBotones}>
                    <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={() => setRegistrando(true)}>
                        <i className="bx bx-plus" aria-hidden="true" />
                        Registrar gasto
                    </button>
                </div>
            </header>

            <div className={styles.filtrosGastos}>
                <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} aria-label="Desde" title="Desde" />
                <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" title="Hasta" />
                <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar en la descripción" aria-label="Buscar" />
                <select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
                    <option value="">Todos</option>
                    <option value="activo">Vigentes</option>
                    <option value="anulado">Anulados</option>
                </select>
            </div>

            {data && (
                <section className={styles.rejilla}>
                    <article className={styles.bloque}>
                        <h4>Total en gastos</h4>
                        <strong className={styles.totalGastos}>{formatMoney(data.total_monto)}</strong>
                        <span className={ui.ayuda}>Solo gastos vigentes del rango elegido.</span>
                    </article>
                    <article className={styles.bloque}>
                        <h4>Por método</h4>
                        {data.por_metodo.length === 0 && <span className={ui.ayuda}>Sin gastos.</span>}
                        {data.por_metodo.map((m) => (
                            <div key={m.id_metodo}>
                                <span>{m.metodo}</span>
                                <span>{formatMoney(m.total)}</span>
                            </div>
                        ))}
                    </article>
                </section>
            )}

            {isLoading && <Cargando />}
            {error && <MensajeError msg={error.message} />}
            {!isLoading && !error && gastos.length === 0 && <EstadoVacio icono="bx bx-money-withdraw" titulo="Sin gastos en este rango" />}

            {gastos.length > 0 && (
                <div className={tabla.tablaContenedor}>
                    <table className={tabla.tabla}>
                        <thead>
                            <tr>
                                <th>Fecha</th>
                                <th>Descripción</th>
                                <th>Método</th>
                                <th>Monto</th>
                                <th>Registró</th>
                                {esAdmin && <th />}
                            </tr>
                        </thead>
                        <tbody>
                            {gastos.map((g) => {
                                const anulado = g.estado === "anulado";
                                return (
                                    <tr key={g.id_gasto} className={anulado ? styles.gastoAnulado : undefined}>
                                        <td data-etiqueta="Fecha">{formatoFechaHora(g.fecha)}</td>
                                        <td data-etiqueta="Descripción">
                                            <span>
                                                {g.descripcion}
                                                {anulado && (
                                                    <small>
                                                        <Etiqueta tipo="neutro">Anulado</Etiqueta> {g.motivo_anulacion}
                                                        {g.usuario_anulacion ? ` · ${g.usuario_anulacion}` : ""}
                                                    </small>
                                                )}
                                            </span>
                                        </td>
                                        <td data-etiqueta="Método">{g.metodo}</td>
                                        <td data-etiqueta="Monto" className={anulado ? undefined : tabla.negativo}>
                                            {formatMoney(g.monto)}
                                        </td>
                                        <td data-etiqueta="Registró">{g.usuario || "—"}</td>
                                        {esAdmin && (
                                            <td data-etiqueta="">
                                                {!anulado && (
                                                    <button type="button" className={`${ui.boton} ${ui.pequeno}`} onClick={() => pedirAnulacion(g)}>
                                                        <i className="bx bx-undo" aria-hidden="true" />
                                                        Anular
                                                    </button>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {registrando && <ModalGasto alCerrar={() => setRegistrando(false)} />}
        </main>
    );
}
