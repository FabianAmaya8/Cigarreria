import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";
import { intervaloRefrescoMesas } from "@/modulos/pos/configuracion/pos.configuracion";
import useMesas from "@/modulos/pos/hooks/useMesas";
import useMesa from "@/modulos/pos/hooks/useMesa";
import useAhora from "@/modulos/pos/hooks/useAhora";
import { useProductosPos } from "@/modulos/pos/hooks/usePosGlobal";
import { mesasDelLocal } from "@/modulos/pos/utilidades/mesas";
import { pedirApodo } from "@/modulos/pos/utilidades/apodo";
import TarjetaMesa from "@/modulos/pos/componentes/TarjetaMesa";
import DetalleMesa from "@/modulos/pos/componentes/DetalleMesa";
import ModalRonda from "@/modulos/pos/componentes/ModalRonda";
import ModalCerrarMesa from "@/modulos/pos/componentes/ModalCerrarMesa";
import ModalResumenVenta from "@/modulos/pos/componentes/ModalResumenVenta";
import ModalAbonoMesa from "@/modulos/pos/componentes/ModalAbonoMesa";
import { formatMoney } from "@/compartido/utilidades/formato";
import { claveOperacion } from "@/modulos/deudas/utilidades/deudas";
import { useClientes, useCrearUsuario } from "@/modulos/usuarios/hooks/useUsuarios";
import styles from "@/modulos/pos/estilos/PaginaMesas.module.scss";

const FILTROS = { todas: "Todas", ocupadas: "Ocupadas", disponibles: "Disponibles" };

/**
 * Vista de Mesas (pensada para el celular del mesero): tarjetas con el estado
 * de cada mesa y, al elegir una, su información y el historial de rondas.
 * Desde aquí también se cobra: cerrar como venta o deuda (misma modal y
 * reglas del POS) o abonar solo una parte, que se registra como venta.
 * La mesa rápida no aparece aquí: es independiente de este sistema.
 */
export default function PaginaMesas() {
    const ahora = useAhora();
    const mesasQuery = useMesas({ refetchInterval: intervaloRefrescoMesas });
    const { productos, productosLoading } = useProductosPos();

    const [filtro, setFiltro] = useState("todas");
    const [idSeleccionada, setIdSeleccionada] = useState(null);
    const [openRonda, setOpenRonda] = useState(false);
    // Cierre completo: "venta" | "deuda" | null.
    const [tipoCierre, setTipoCierre] = useState(null);
    // Abono parcial: { paso: "seleccion" | "pago", seleccion, cuerpo, total, clave }.
    const [abono, setAbono] = useState(null);
    // Resumen tras cobrar: { resultado, pagos, cliente, aviso }.
    const [resumen, setResumen] = useState(null);

    // Evita enviar dos veces el cobro con un doble toque en el celular.
    const enviando = useRef(false);

    const { data: clientes = [] } = useClientes();
    const crearCliente = useCrearUsuario();

    // useMesa necesita un id; sin selección no consulta nada (enabled: !!idMesa).
    const mesaHook = useMesa(idSeleccionada);

    const mesas = mesasDelLocal(mesasQuery.data || []);
    const ocupadas = mesas.filter((m) => m.ocupada).length;
    const visibles = mesas.filter((m) =>
        filtro === "ocupadas" ? m.ocupada : filtro === "disponibles" ? !m.ocupada : true
    );
    const resumenSeleccionada = mesas.find((m) => m.id_mesa === idSeleccionada);
    const metodosPago = mesaHook.metodosPagoQuery.data || [];

    const cerrarMesa = async (payload) => {
        if (enviando.current) return;
        enviando.current = true;
        try {
            const resultado = await mesaHook.cerrar.mutateAsync(payload);
            const cliente = clientes.find((u) => u.id_usuario === payload.id_usuario_deuda);
            setTipoCierre(null);
            setIdSeleccionada(null);
            setResumen({ resultado, pagos: payload.pagos || [], cliente: cliente?.nombre || cliente?.usuario });
        } catch (error) {
            errorGrave("No se pudo cerrar la mesa", error);
        } finally {
            enviando.current = false;
        }
    };

    const pagarAbono = async (payload) => {
        if (enviando.current) return;
        enviando.current = true;
        try {
            const resultado = await mesaHook.abonar.mutateAsync({
                ...abono.cuerpo,
                pagos: payload.pagos.map((p) => ({ id_metodo: Number(p.id_metodo), monto: Number(p.monto) })),
                observaciones: payload.observaciones,
                // Misma clave en los reintentos de este abono: no se cobra dos veces.
                clave_operacion: abono.clave,
            });
            setAbono(null);
            if (resultado.mesa_cerrada) setIdSeleccionada(null);
            setResumen({
                resultado,
                pagos: payload.pagos,
                aviso: resultado.mesa_cerrada
                    ? "Se pagó todo: la mesa quedó cerrada."
                    : `Abono registrado. En la mesa quedan ${formatMoney(resultado.mesa?.total)} por cobrar.`,
            });
        } catch (error) {
            errorGrave("No se pudo registrar el abono", error);
        } finally {
            enviando.current = false;
        }
    };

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
                                onCobrar={() => setTipoCierre("venta")}
                                onDeuda={() => setTipoCierre("deuda")}
                                onAbonar={() => setAbono({ paso: "seleccion" })}
                            />
                        </aside>
                    )}
                </div>
            )}

            {/* COBRO: misma modal de cierre que el POS (se monta al abrirla) */}
            {tipoCierre && mesaHook.data && (
                <ModalCerrarMesa
                    open
                    tipo={tipoCierre}
                    total={mesaHook.data.total || 0}
                    onClose={() => setTipoCierre(null)}
                    onConfirm={cerrarMesa}
                    formatearPrecio={formatMoney}
                    metodosPago={metodosPago}
                    usuarios={clientes}
                    alCrearCliente={(usuario) => crearCliente.mutateAsync({ nombre: usuario, usuario })}
                />
            )}

            {abono?.paso === "seleccion" && mesaHook.data && (
                <ModalAbonoMesa
                    mesa={mesaHook.data}
                    inicial={abono.seleccion}
                    alCerrar={() => setAbono(null)}
                    alContinuar={({ seleccion, cuerpo, total }) =>
                        setAbono({ paso: "pago", seleccion, cuerpo, total, clave: claveOperacion() })
                    }
                />
            )}

            {abono?.paso === "pago" && (
                <ModalCerrarMesa
                    open
                    tipo="venta"
                    total={abono.total}
                    titulo={`Abono de ${formatMoney(abono.total)} · Mesa ${idSeleccionada}`}
                    observacionInicial={`Abono de la mesa ${idSeleccionada}`}
                    // Cancelar vuelve a la selección, conservando lo elegido.
                    onClose={() => setAbono({ paso: "seleccion", seleccion: abono.seleccion })}
                    onConfirm={pagarAbono}
                    formatearPrecio={formatMoney}
                    metodosPago={metodosPago}
                />
            )}

            {resumen && (
                <ModalResumenVenta
                    resultado={resumen.resultado}
                    pagos={resumen.pagos}
                    metodosPago={metodosPago}
                    cliente={resumen.cliente}
                    aviso={resumen.aviso}
                    alCerrar={() => setResumen(null)}
                />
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
