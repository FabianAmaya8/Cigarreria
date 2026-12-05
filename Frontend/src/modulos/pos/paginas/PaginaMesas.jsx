import { useState } from "react";
import { Link } from "react-router-dom";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";
import { POS_CONFIG } from "@/modulos/pos/configuracion/pos.configuracion";
import useMesas from "@/modulos/pos/hooks/useMesas";
import useMesa from "@/modulos/pos/hooks/useMesa";
import useAhora from "@/modulos/pos/hooks/useAhora";
import { useProductosPos } from "@/modulos/pos/hooks/usePosGlobal";
import { mesasDelLocal } from "@/modulos/pos/utilidades/mesas";
import { pedirApodo } from "@/modulos/pos/utilidades/apodo";
import TarjetaMesa from "@/modulos/pos/componentes/TarjetaMesa";
import DetalleMesa from "@/modulos/pos/componentes/DetalleMesa";
import ModalRonda from "@/modulos/pos/componentes/ModalRonda";
import styles from "@/modulos/pos/estilos/PaginaMesas.module.scss";

const FILTROS = { todas: "Todas", ocupadas: "Ocupadas", disponibles: "Disponibles" };

/**
 * Vista de Mesas (pensada para el celular del mesero): tarjetas con el estado
 * de cada mesa y, al elegir una, su información y el historial de rondas.
 * La mesa rápida no aparece aquí: es independiente de este sistema.
 */
export default function PaginaMesas() {
    const ahora = useAhora();
    const mesasQuery = useMesas({ refetchInterval: POS_CONFIG.REFRESCO_MESAS_MS });
    const { productos, productosLoading } = useProductosPos();

    const [filtro, setFiltro] = useState("todas");
    const [idSeleccionada, setIdSeleccionada] = useState(null);
    const [openRonda, setOpenRonda] = useState(false);

    // useMesa necesita un id; sin selección no consulta nada (enabled: !!idMesa).
    const mesaHook = useMesa(idSeleccionada);

    const mesas = mesasDelLocal(mesasQuery.data || []);
    const ocupadas = mesas.filter((m) => m.ocupada).length;
    const visibles = mesas.filter((m) =>
        filtro === "ocupadas" ? m.ocupada : filtro === "disponibles" ? !m.ocupada : true
    );
    const resumenSeleccionada = mesas.find((m) => m.id_mesa === idSeleccionada);

    const cambiarApodo = async () => {
        const apodo = await pedirApodo(idSeleccionada, mesaHook.data?.apodo);
        if (apodo === null) return;
        try {
            await mesaHook.apodo.mutateAsync(apodo);
            notificar(apodo ? "Apodo guardado" : "Apodo quitado");
        } catch (error) {
            errorGrave("No se pudo guardar el apodo", error);
        }
    };

    const guardarRonda = async (payload) => {
        try {
            const mesa = await mesaHook.ronda.mutateAsync(payload);
            const numero = mesa?.rondas?.[mesa.rondas.length - 1]?.numero;
            setOpenRonda(false);
            notificar(numero ? `Ronda ${numero} registrada` : "Ronda registrada");
        } catch (error) {
            errorGrave("No se pudo registrar la ronda", error);
        }
    };

    return (
        <div className={`${styles.pagina} ${idSeleccionada ? styles.conDetalle : ""}`}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Mesas</h2>
                    <p>
                        {ocupadas} ocupadas · {mesas.length - ocupadas} disponibles
                    </p>
                </div>
                <div className={ui.grupoBotones}>
                    <Link to="/pos" className={ui.boton}>
                        <i className="bx bx-cart" aria-hidden="true" /> Ir al POS
                    </Link>
                </div>
            </header>

            <div className={styles.filtros} role="tablist">
                {Object.entries(FILTROS).map(([clave, texto]) => (
                    <button
                        key={clave}
                        type="button"
                        role="tab"
                        aria-selected={filtro === clave}
                        className={filtro === clave ? styles.filtroActivo : undefined}
                        onClick={() => setFiltro(clave)}
                    >
                        {texto}
                    </button>
                ))}
            </div>

            {mesasQuery.isLoading ? (
                <Cargando />
            ) : mesasQuery.error ? (
                <MensajeError msg={mesasQuery.error.message} />
            ) : (
                <div className={styles.contenido}>
                    <div className={styles.cuadricula}>
                        {visibles.map((mesa) => (
                            <TarjetaMesa
                                key={mesa.id_mesa}
                                mesa={mesa}
                                ahora={ahora}
                                seleccionada={mesa.id_mesa === idSeleccionada}
                                onClick={() => setIdSeleccionada(mesa.id_mesa)}
                            />
                        ))}
                    </div>

                    {idSeleccionada && (
                        <aside className={styles.panelDetalle}>
                            <DetalleMesa
                                consulta={mesaHook}
                                marca={resumenSeleccionada?.ultima_actividad}
                                ahora={ahora}
                                onVolver={() => setIdSeleccionada(null)}
                                onAgregarRonda={() => setOpenRonda(true)}
                                onApodo={cambiarApodo}
                            />
                        </aside>
                    )}
                </div>
            )}

            {openRonda && mesaHook.data && (
                productosLoading ? (
                    <Cargando />
                ) : (
                    <ModalRonda
                        mesa={mesaHook.data}
                        productos={productos}
                        alCerrar={() => setOpenRonda(false)}
                        alConfirmar={guardarRonda}
                    />
                )
            )}
        </div>
    );
}
