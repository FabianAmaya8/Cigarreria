import { useState } from "react";
import styles from "@/modulos/finanzas/estilos/Finanzas.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { EstadoVacio } from "@/compartido/ui/Etiqueta";
import Paginador from "@/compartido/ui/Paginador";
import TablaLibro from "@/modulos/finanzas/componentes/TablaLibro";
import { useCajas, useMovimientosLibro } from "@/modulos/finanzas/hooks/useFinanzas";
import { obtenerMovimientosLibro } from "@/modulos/finanzas/servicios/cajas.servicio";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { descargarCsv } from "@/compartido/utilidades/csv";
import { formatoFechaHora, hoyNegocioISO } from "@/compartido/utilidades/fechas";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";
import { nombreTipoMovimiento, TIPOS_MOVIMIENTO } from "@/modulos/finanzas/utilidades/finanzas.utilidades";

// Límite de filas por descarga para no saturar el navegador.
const MAXIMO_CSV = 10000;
const LOTE_CSV = 1000;

/** Libro mayor (decisión D8): consulta con filtros y exportación a CSV. */
export default function PaginaLibroMayor() {
    const { user } = useSesion();
    const esAdmin = user?.rol === 1;
    const { data: cajas = [] } = useCajas();

    const [desde, setDesde] = useState(hoyNegocioISO());
    const [hasta, setHasta] = useState(hoyNegocioISO());
    const [idCaja, setIdCaja] = useState("");
    const [tipo, setTipo] = useState("");
    const [pagina, setPagina] = useState(1);
    const [limite, setLimite] = useState(50);
    const [exportando, setExportando] = useState(false);

    const filtros = { desde, hasta, id_caja: idCaja, tipo };
    const { data, isLoading, error, isFetching } = useMovimientosLibro({ ...filtros, pagina, limite });
    const total = data?.total || 0;

    const conFiltro = (asignar) => (evento) => {
        asignar(evento.target.value);
        setPagina(1);
    };

    const exportar = async () => {
        setExportando(true);
        try {
            const filas = [];
            for (let numero = 1; filas.length < Math.min(total, MAXIMO_CSV); numero += 1) {
                const lote = await obtenerMovimientosLibro({ ...filtros, pagina: numero, limite: LOTE_CSV });
                filas.push(...lote.items);
                if (lote.items.length < LOTE_CSV) break;
            }
            descargarCsv(`libro-mayor_${desde || "inicio"}_${hasta || "hoy"}.csv`, [
                { titulo: "Id", valor: (m) => m.id_movimiento },
                { titulo: "Fecha (Bogotá)", valor: (m) => formatoFechaHora(m.fecha, "") },
                { titulo: "Tipo", valor: (m) => nombreTipoMovimiento(m.tipo_movimiento) },
                { titulo: "Naturaleza", valor: (m) => m.naturaleza },
                { titulo: "Origen", valor: (m) => m.origen_nombre || `${m.origen_tipo} ${m.origen_id ?? ""}`.trim() },
                { titulo: "Destino", valor: (m) => m.destino_nombre || `${m.destino_tipo} ${m.destino_id ?? ""}`.trim() },
                { titulo: "Sentido", valor: (m) => m.sentido || "" },
                { titulo: "Monto", valor: (m) => Number(m.monto) },
                { titulo: "Concepto", valor: (m) => m.concepto || "" },
                { titulo: "Observaciones", valor: (m) => m.observaciones || "" },
                { titulo: "Estado", valor: (m) => (m.revertido ? "revertido" : m.estado) },
                { titulo: "Usuario", valor: (m) => m.usuario || "" },
            ], filas);
            notificar(total > MAXIMO_CSV ? `Se exportaron las primeras ${MAXIMO_CSV} filas` : "CSV descargado");
        } catch (fallo) {
            errorGrave("No se pudo exportar", fallo);
        } finally {
            setExportando(false);
        }
    };

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Libro mayor</h2>
                    <p>
                        {total} movimiento(s){isFetching && !isLoading ? " · actualizando..." : ""}
                    </p>
                </div>
                <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={exportar} disabled={!total || exportando}>
                    <i className="bx bx-download" aria-hidden="true" />
                    {exportando ? "Exportando..." : "Exportar CSV"}
                </button>
            </header>

            <div className={ui.grupoBotones}>
                <input type="date" value={desde} onChange={conFiltro(setDesde)} aria-label="Desde" title="Desde" />
                <input type="date" value={hasta} onChange={conFiltro(setHasta)} aria-label="Hasta" title="Hasta" />
                <select value={idCaja} onChange={conFiltro(setIdCaja)} aria-label="Caja">
                    <option value="">Todas las cajas</option>
                    {cajas.map((c) => (
                        <option key={c.id_caja} value={c.id_caja}>
                            {c.nombre}
                        </option>
                    ))}
                </select>
                <select value={tipo} onChange={conFiltro(setTipo)} aria-label="Tipo">
                    <option value="">Todos los tipos</option>
                    {Object.entries(TIPOS_MOVIMIENTO).map(([valor, texto]) => (
                        <option key={valor} value={valor}>
                            {texto}
                        </option>
                    ))}
                </select>
            </div>

            {isLoading && <Cargando />}
            {error && <MensajeError msg={error.message} />}
            {!isLoading && !error && total === 0 && <EstadoVacio icono="bx bx-book" titulo="Sin movimientos con estos filtros" />}
            {total > 0 && <TablaLibro movimientos={data.items} esAdmin={esAdmin} conSentido={Boolean(idCaja)} />}

            <Paginador
                pagina={pagina}
                paginas={Math.max(1, Math.ceil(total / limite))}
                total={total}
                porPagina={limite}
                irA={setPagina}
                cambiarPorPagina={(cantidad) => {
                    setLimite(cantidad);
                    setPagina(1);
                }}
                opciones={[25, 50, 100]}
            />
        </main>
    );
}
