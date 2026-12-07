import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha, marcaTiempo } from "@/compartido/utilidades/fechas";
import { normalizar } from "@/compartido/utilidades/texto";
import styles from "@/modulos/deudas/estilos/Deudas.module.scss";
import useListaDeudas from "@/modulos/deudas/hooks/useListaDeudas";
import ResumenDeudas from "@/modulos/deudas/componentes/ResumenDeudas";
import TarjetaDeuda from "@/modulos/deudas/componentes/TarjetaDeuda";
import Progreso from "@/modulos/deudas/componentes/Progreso";
import { iniciales, textoAntiguedad } from "@/modulos/deudas/utilidades/deudas";

const ORDENES = {
    recientes: (a, b) => marcaTiempo(b.fecha) - marcaTiempo(a.fecha),
    antiguas: (a, b) => marcaTiempo(a.fecha) - marcaTiempo(b.fecha),
    mayorSaldo: (a, b) => Number(b.saldo) - Number(a.saldo),
    menorSaldo: (a, b) => Number(a.saldo) - Number(b.saldo),
};

/** Filtro de estado: abiertas = pendientes y abonadas. */
const FILTROS_ESTADO = {
    abiertas: (d) => d.estado !== "pagada",
    pendiente: (d) => d.estado === "pendiente",
    parcial: (d) => d.estado === "parcial",
    pagada: (d) => d.estado === "pagada",
    todas: () => true,
};

/** Junta las deudas de cada cliente (vista "Por cliente"). */
function agruparPorCliente(deudas) {
    const grupos = new Map();
    deudas.forEach((d) => {
        const grupo = grupos.get(d.id_usuario) || {
            id_usuario: d.id_usuario,
            usuario_nombre: d.usuario_nombre,
            usuario_usuario: d.usuario_usuario,
            total: 0,
            saldo: 0,
            fecha: d.fecha,
            deudas: [],
        };
        grupo.total += Number(d.total || 0);
        grupo.saldo += Number(d.saldo || 0);
        // La más antigua define la antigüedad del cliente.
        if (marcaTiempo(d.fecha) < marcaTiempo(grupo.fecha)) grupo.fecha = d.fecha;
        grupo.deudas.push(d);
        grupos.set(d.id_usuario, grupo);
    });
    return [...grupos.values()];
}

/**
 * Deudas para el personal: resumen de las abiertas, búsqueda, filtro de estado
 * (incluye el historial de pagadas), orden y dos vistas, por deuda o por
 * cliente. Las deudas se crean cerrando una mesa del POS como deuda.
 */
export default function PaginaListaDeudas() {
    // Se piden todas una vez; el filtro de estado es local.
    const { data: deudas = [], isLoading, error } = useListaDeudas("todas");
    const abiertas = useMemo(() => deudas.filter(FILTROS_ESTADO.abiertas), [deudas]);
    const [busqueda, setBusqueda] = useState("");
    const [estado, setEstado] = useState("abiertas");
    const [orden, setOrden] = useState("recientes");
    const [vista, setVista] = useState("deuda");

    const filtradas = useMemo(() => {
        const termino = normalizar(busqueda.trim());
        return deudas
            .filter(FILTROS_ESTADO[estado])
            .filter(
                (d) =>
                    !termino ||
                    normalizar(`${d.usuario_nombre} ${d.usuario_usuario} ${d.observaciones || ""} ${d.id_deuda}`).includes(termino)
            )
            .sort(ORDENES[orden]);
    }, [deudas, busqueda, estado, orden]);

    const clientes = useMemo(() => agruparPorCliente(filtradas).sort(ORDENES[orden]), [filtradas, orden]);
    const hayFiltros = Boolean(busqueda.trim()) || estado !== "abiertas";

    return (
        <main className={styles.contenedor}>
            <header className={styles.encabezado}>
                <div>
                    <h2>Deudas</h2>
                    <p>Cuentas de los clientes. Toca una para ver el detalle, registrar abonos o revisar el historial.</p>
                </div>
                <Link to="/pos" className={`${ui.boton} ${ui.primario}`}>
                    <i className="bx bx-cart" aria-hidden="true" />
                    <span className={styles.textoLargo}>Nueva deuda en el POS</span>
                    <span className={styles.textoCorto}>POS</span>
                </Link>
            </header>

            {!isLoading && !error && <ResumenDeudas deudas={abiertas} />}

            <div className={styles.filtros}>
                <label className={styles.buscador}>
                    <i className="bx bx-search" aria-hidden="true" />
                    <input
                        type="search"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        placeholder="Buscar cliente u observación"
                        aria-label="Buscar deudas"
                    />
                </label>
                <select className={styles.selector} value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
                    <option value="abiertas">Abiertas</option>
                    <option value="pendiente">Sin abonos</option>
                    <option value="parcial">Abonadas</option>
                    <option value="pagada">Pagadas</option>
                    <option value="todas">Todas</option>
                </select>
                <select className={styles.selector} value={orden} onChange={(e) => setOrden(e.target.value)} aria-label="Ordenar">
                    <option value="recientes">Recientes</option>
                    <option value="antiguas">Antiguas</option>
                    <option value="mayorSaldo">Mayor saldo</option>
                    <option value="menorSaldo">Menor saldo</option>
                </select>
                <div className={styles.segmento} role="radiogroup" aria-label="Vista">
                    <button
                        type="button"
                        role="radio"
                        aria-checked={vista === "deuda"}
                        title="Por deuda"
                        className={vista === "deuda" ? styles.segmentoActivo : undefined}
                        onClick={() => setVista("deuda")}
                    >
                        <i className="bx bx-receipt" aria-hidden="true" />
                        <span className={styles.textoLargo}>Por deuda</span>
                    </button>
                    <button
                        type="button"
                        role="radio"
                        aria-checked={vista === "cliente"}
                        title="Por cliente"
                        className={vista === "cliente" ? styles.segmentoActivo : undefined}
                        onClick={() => setVista("cliente")}
                    >
                        <i className="bx bx-user" aria-hidden="true" />
                        <span className={styles.textoLargo}>Por cliente</span>
                    </button>
                </div>
            </div>

            {isLoading && <Cargando />}
            {error && <MensajeError msg={error.message} />}

            {!isLoading && !error && filtradas.length === 0 && (
                <EstadoVacio
                    icono={hayFiltros ? "bx bx-search-alt" : "bx bx-happy-beaming"}
                    titulo={hayFiltros ? "Nada coincide con el filtro" : "No hay deudas abiertas"}
                    texto={hayFiltros ? "Prueba con otro nombre u otro estado." : "Todos los clientes están al día."}
                />
            )}

            {vista === "deuda" && filtradas.length > 0 && (
                <section className={styles.lista}>
                    {filtradas.map((deuda) => (
                        <TarjetaDeuda key={deuda.id_deuda} deuda={deuda} />
                    ))}
                </section>
            )}

            {vista === "cliente" && clientes.length > 0 && (
                <section className={styles.lista}>
                    {clientes.map((cliente) => (
                        <article key={cliente.id_usuario} className={styles.tarjeta}>
                            <div className={styles.tarjetaCabecera}>
                                <span className={styles.avatar}>{iniciales(cliente.usuario_nombre)}</span>
                                <div>
                                    <strong>{cliente.usuario_nombre}</strong>
                                    <small>
                                        @{cliente.usuario_usuario} · {cliente.deudas.length} {cliente.deudas.length === 1 ? "deuda" : "deudas"} · desde{" "}
                                        {textoAntiguedad(cliente.fecha).toLowerCase()}
                                    </small>
                                </div>
                            </div>
                            <div className={styles.montos}>
                                <div>
                                    <span>Saldo pendiente</span>
                                    <strong className={styles.saldo}>{formatMoney(cliente.saldo)}</strong>
                                </div>
                                <div>
                                    <span>Total original</span>
                                    <b>{formatMoney(cliente.total)}</b>
                                </div>
                            </div>
                            <Progreso deuda={cliente} />
                            <ul className={styles.deudasCliente}>
                                {cliente.deudas.map((d) => (
                                    <li key={d.id_deuda}>
                                        <Link to={`/deudas/${d.id_deuda}`}>
                                            <span>
                                                #{d.id_deuda} <small>· {formatoFecha(d.fecha)}</small>
                                            </span>
                                            <b>{formatMoney(d.saldo)}</b>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </article>
                    ))}
                </section>
            )}
        </main>
    );
}
