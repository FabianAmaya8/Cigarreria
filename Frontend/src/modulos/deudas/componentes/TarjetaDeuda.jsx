import { Link } from "react-router-dom";
import Etiqueta from "@/compartido/ui/Etiqueta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha } from "@/compartido/utilidades/fechas";
import styles from "@/modulos/deudas/estilos/Deudas.module.scss";
import Progreso from "@/modulos/deudas/componentes/Progreso";
import { estadoDeuda, iniciales, textoAntiguedad } from "@/modulos/deudas/utilidades/deudas";

/** Tarjeta de una deuda: cliente, saldo, progreso de pago y antigüedad. */
export default function TarjetaDeuda({ deuda, mostrarCliente = true }) {
    const estado = estadoDeuda(deuda.estado);
    const saldo = Number(deuda.saldo || 0);

    return (
        <Link to={`/deudas/${deuda.id_deuda}`} className={styles.tarjeta}>
            <div className={styles.tarjetaCabecera}>
                {mostrarCliente && <span className={styles.avatar}>{iniciales(deuda.usuario_nombre)}</span>}
                <div>
                    <strong>{mostrarCliente ? deuda.usuario_nombre : `Deuda #${deuda.id_deuda}`}</strong>
                    <small>
                        {mostrarCliente ? `@${deuda.usuario_usuario} · ` : ""}
                        {formatoFecha(deuda.fecha)} · {textoAntiguedad(deuda.fecha)}
                    </small>
                </div>
                <Etiqueta tipo={estado.tipo} icono={estado.icono}>
                    {estado.texto}
                </Etiqueta>
            </div>

            <div className={styles.montos}>
                <div>
                    <span>Saldo pendiente</span>
                    <strong className={`${styles.saldo} ${saldo === 0 ? styles.saldoCero : ""}`}>{formatMoney(saldo)}</strong>
                </div>
                <div>
                    <span>Total original</span>
                    <b>{formatMoney(deuda.total)}</b>
                </div>
            </div>

            <Progreso deuda={deuda} />

            <div className={styles.pie}>
                <span>
                    {deuda.observaciones ? (
                        <>
                            <i className="bx bx-note" aria-hidden="true" /> {deuda.observaciones}
                        </>
                    ) : (
                        <>#{deuda.id_deuda}</>
                    )}
                </span>
                <span className={styles.verMas}>
                    Ver detalle <i className="bx bx-chevron-right" aria-hidden="true" />
                </span>
            </div>
        </Link>
    );
}
