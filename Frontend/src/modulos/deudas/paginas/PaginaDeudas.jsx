import { useState } from "react";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { formatMoney } from "@/compartido/utilidades/formato";
import styles from "@/modulos/deudas/estilos/Deudas.module.scss";
import useDeudasUsuario from "@/modulos/deudas/hooks/useDeudasUsuario";
import TarjetaDeuda from "@/modulos/deudas/componentes/TarjetaDeuda";
import PaginaListaDeudas from "@/modulos/deudas/paginas/PaginaListaDeudas";

/**
 * /deudas: el personal ve directamente todas las deudas abiertas; el cliente
 * ve las suyas con el total que debe.
 */
export default function PaginaDeudas() {
    const { user } = useSesion();
    const esPersonal = user?.rol === 1 || user?.rol === 2;

    if (esPersonal) return <PaginaListaDeudas />;
    return <MisDeudas idUsuario={user?.id} />;
}

function MisDeudas({ idUsuario }) {
    const { data, isLoading, error } = useDeudasUsuario(idUsuario, "todas");
    const [pestana, setPestana] = useState("abiertas");
    const todas = Array.isArray(data) ? data : [];
    const deudas = todas.filter((d) => d.estado !== "pagada");
    const pagadas = todas.filter((d) => d.estado === "pagada");
    const saldo = deudas.reduce((s, d) => s + Number(d.saldo || 0), 0);
    const visibles = pestana === "abiertas" ? deudas : pagadas;

    return (
        <main className={styles.contenedor}>
            <header className={styles.encabezado}>
                <div>
                    <h2>Mis deudas</h2>
                    <p>Lo que tienes pendiente en la tienda y los abonos que has hecho.</p>
                </div>
            </header>

            {isLoading && <Cargando />}
            {error && <MensajeError msg={error.message} />}

            {!isLoading && !error && (
                <>
                    <section className={styles.ilustracion}>
                        <i className={deudas.length ? "bx bx-wallet" : "bx bx-happy-beaming"} aria-hidden="true" />
                        <div>
                            <span>{deudas.length ? "Total pendiente" : "Estás al día"}</span>
                            <strong>{formatMoney(saldo)}</strong>
                            {deudas.length > 0 && (
                                <span>
                                    {deudas.length} {deudas.length === 1 ? "deuda abierta" : "deudas abiertas"}
                                </span>
                            )}
                        </div>
                    </section>

                    <div className={styles.segmento} role="tablist" aria-label="Mis deudas">
                        {[
                            ["abiertas", `Abiertas (${deudas.length})`, "bx bx-time-five"],
                            ["pagadas", `Pagadas (${pagadas.length})`, "bx bx-check-circle"],
                        ].map(([valor, texto, icono]) => (
                            <button
                                key={valor}
                                type="button"
                                role="tab"
                                aria-selected={pestana === valor}
                                className={pestana === valor ? styles.segmentoActivo : undefined}
                                onClick={() => setPestana(valor)}
                            >
                                <i className={icono} aria-hidden="true" /> {texto}
                            </button>
                        ))}
                    </div>

                    {visibles.length === 0 ? (
                        pestana === "abiertas" ? (
                            <EstadoVacio icono="bx bx-check-circle" titulo="No tienes deudas pendientes" texto="¡Gracias por estar al día!" />
                        ) : (
                            <EstadoVacio icono="bx bx-history" titulo="Aún no hay deudas pagadas" />
                        )
                    ) : (
                        <section className={styles.lista}>
                            {visibles.map((deuda) => (
                                <TarjetaDeuda key={deuda.id_deuda} deuda={deuda} mostrarCliente={false} />
                            ))}
                        </section>
                    )}
                </>
            )}
        </main>
    );
}
