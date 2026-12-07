import { useState } from "react";
import styles from "@/modulos/finanzas/estilos/Finanzas.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import Paginador from "@/compartido/ui/Paginador";
import TablaLibro from "@/modulos/finanzas/componentes/TablaLibro";
import ModalAjusteCaja from "@/modulos/finanzas/componentes/ModalAjusteCaja";
import ModalEnvioBolsillos from "@/modulos/finanzas/componentes/ModalEnvioBolsillos";
import { useCajas, useMovimientosLibro } from "@/modulos/finanzas/hooks/useFinanzas";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { formatMoney } from "@/compartido/utilidades/formato";
import { TIPOS_MOVIMIENTO } from "@/modulos/finanzas/utilidades/finanzas.utilidades";

/**
 * Cajas (decisión D2): saldo de las tres cajas y si coincide con el libro mayor;
 * historial de movimientos de la caja elegida. Solo el administrador ajusta y revierte.
 */
export default function PaginaCajas() {
    const { user } = useSesion();
    const esAdmin = user?.rol === 1;
    const { data: cajas = [], isLoading, error } = useCajas();

    const [idCaja, setIdCaja] = useState(null);
    const [desde, setDesde] = useState("");
    const [hasta, setHasta] = useState("");
    const [tipo, setTipo] = useState("");
    const [pagina, setPagina] = useState(1);
    const [ajustando, setAjustando] = useState(false);
    // Caja de Chance o Recargas desde la que se envía a bolsillos (decisión P1).
    const [cajaEnvio, setCajaEnvio] = useState(null);

    const cajaElegida = idCaja ?? cajas[0]?.id_caja;
    const movimientos = useMovimientosLibro(
        { id_caja: cajaElegida, desde, hasta, tipo, pagina, limite: 25 },
        { enabled: Boolean(cajaElegida) },
    );

    const conFiltro = (asignar) => (evento) => {
        asignar(evento.target.value);
        setPagina(1);
    };

    if (isLoading) return <Cargando />;
    if (error) return <MensajeError msg={error.message} />;

    const descuadre = cajas.some((c) => !c.coincide);
    const total = movimientos.data?.total || 0;
    const nombreCaja = cajas.find((c) => c.id_caja === cajaElegida)?.nombre;
    const hayFiltros = Boolean(desde || hasta || tipo);

    const limpiarFiltros = () => {
        setDesde("");
        setHasta("");
        setTipo("");
        setPagina(1);
    };

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Cajas</h2>
                    <p>Saldo contable de cada caja según sus movimientos.</p>
                </div>
                {esAdmin && (
                    <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={() => setAjustando(true)}>
                        <i className="bx bx-slider-alt" aria-hidden="true" />
                        Ajustar saldo
                    </button>
                )}
            </header>

            {descuadre && (
                <p className={ui.errorGeneral}>
                    Alguna caja no coincide con el libro mayor. Un cierre sería rechazado hasta revisar la diferencia.
                </p>
            )}

            <section className={styles.cajas}>
                {cajas.map((caja) => (
                    <button
                        key={caja.id_caja}
                        type="button"
                        className={`${styles.caja} ${caja.id_caja === cajaElegida ? styles.cajaElegida : ""}`}
                        onClick={() => {
                            setIdCaja(caja.id_caja);
                            setPagina(1);
                        }}
                        aria-pressed={caja.id_caja === cajaElegida}
                    >
                        <div className={styles.cajaCabecera}>
                            <span className={styles.cajaIcono}>
                                <i className="bx bx-wallet" aria-hidden="true" />
                            </span>
                            <h3>{caja.nombre}</h3>
                        </div>
                        <strong className={Number(caja.saldo_actual) < 0 ? styles.negativo : ""}>{formatMoney(caja.saldo_actual)}</strong>
                        <span className={styles.cajaEstado}>
                            {caja.coincide ? (
                                <Etiqueta tipo="exito">Coincide con el libro mayor</Etiqueta>
                            ) : (
                                <Etiqueta tipo="peligro">Libro mayor: {formatMoney(caja.saldo_segun_libro)}</Etiqueta>
                            )}
                        </span>
                        {caja.permite_negativo && <small>Puede quedar en negativo al financiar deudas.</small>}
                        {!caja.permite_negativo && (
                            <span
                                role="button"
                                tabIndex={0}
                                className={`${ui.boton} ${ui.pequeno} ${styles.cajaAccion}`}
                                onClick={(evento) => {
                                    evento.stopPropagation();
                                    setCajaEnvio(caja);
                                }}
                                onKeyDown={(evento) => {
                                    if (evento.key === "Enter") {
                                        evento.stopPropagation();
                                        setCajaEnvio(caja);
                                    }
                                }}
                            >
                                <i className="bx bx-wallet-alt" aria-hidden="true" />
                                Enviar a bolsillos
                            </span>
                        )}
                    </button>
                ))}
            </section>

            <section className={styles.panelMovimientos}>
                <header className={styles.panelCabecera}>
                    <div className={styles.panelTitulo}>
                        <span className={styles.panelIcono}>
                            <i className="bx bx-transfer-alt" aria-hidden="true" />
                        </span>
                        <div>
                            <h3>Movimientos de {nombreCaja}</h3>
                            <p>Entradas y salidas registradas en el libro mayor.</p>
                        </div>
                    </div>
                    <span className={styles.contador}>
                        {total} {total === 1 ? "movimiento" : "movimientos"}
                    </span>
                </header>

                <div className={styles.filtrosMovimientos}>
                    <label>
                        <span>Desde</span>
                        <input type="date" value={desde} max={hasta || undefined} onChange={conFiltro(setDesde)} />
                    </label>
                    <label>
                        <span>Hasta</span>
                        <input type="date" value={hasta} min={desde || undefined} onChange={conFiltro(setHasta)} />
                    </label>
                    <label>
                        <span>Tipo</span>
                        <select value={tipo} onChange={conFiltro(setTipo)}>
                            <option value="">Todos los tipos</option>
                            {Object.entries(TIPOS_MOVIMIENTO).map(([valor, texto]) => (
                                <option key={valor} value={valor}>
                                    {texto}
                                </option>
                            ))}
                        </select>
                    </label>
                    {hayFiltros && (
                        <button type="button" className={`${ui.boton} ${ui.pequeno} ${styles.limpiarFiltros}`} onClick={limpiarFiltros}>
                            <i className="bx bx-x" aria-hidden="true" />
                            Limpiar filtros
                        </button>
                    )}
                </div>

                {(movimientos.isLoading || movimientos.error || total === 0) && (
                    <div className={styles.panelEstado}>
                        {movimientos.isLoading && <Cargando />}
                        {movimientos.error && <MensajeError msg={movimientos.error.message} />}
                        {!movimientos.isLoading && !movimientos.error && total === 0 && (
                            <EstadoVacio
                                icono="bx bx-wallet"
                                titulo={hayFiltros ? "Sin movimientos con estos filtros" : "Esta caja aún no tiene movimientos"}
                            />
                        )}
                    </div>
                )}
                {total > 0 && <TablaLibro movimientos={movimientos.data.items} esAdmin={esAdmin} conSentido incrustada />}
                {total > 25 && (
                    <div className={styles.panelPie}>
                        <Paginador pagina={pagina} paginas={Math.ceil(total / 25)} total={total} porPagina={25} irA={setPagina} />
                    </div>
                )}
            </section>

            {cajaEnvio && <ModalEnvioBolsillos caja={cajaEnvio} alCerrar={() => setCajaEnvio(null)} />}
            {ajustando && <ModalAjusteCaja cajas={cajas} idCajaInicial={cajaElegida} alCerrar={() => setAjustando(false)} />}
        </main>
    );
}
