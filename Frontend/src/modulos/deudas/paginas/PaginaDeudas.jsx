import stylesDeuda from "@/modulos/deudas/estilos/Deudas.module.scss";
import { HandCoins, Coins  } from 'lucide-react';
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { NavLink } from "react-router-dom";
import useDeudasUsuario from "@/modulos/deudas/hooks/useDeudasUsuario";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { formatoFecha } from "@/compartido/utilidades/fechas";
import { formatMoney } from "@/compartido/utilidades/formato";

export default function PaginaDeudas() {
    const { user } = useSesion();
    const { data: deudaPersonal, isLoading: loading , error } = useDeudasUsuario(user?.id);

    const opciones = [
        { id: 1, texto: "Lista de deudas", ruta: "/deudas/lista" },
        // Las deudas se registran cerrando una mesa del POS como deuda.
        { id: 2, texto: "Registrar deuda (POS)", ruta: "/pos" },
    ]

    return (
        <main className={`${stylesDeuda.Container}`} >
            
            <h2>Historial de deudas</h2>
            {user?.rol === 1 || user?.rol === 2 ?
            (
                <div className={stylesDeuda.Item}>
                    {opciones.map((opcion) => (
                        <div key={opcion.id} className={stylesDeuda.Opciones}>
                            <NavLink to={opcion.ruta}>
                                <i className="bx bx-list-ul"></i>
                                {opcion.texto}
                            </NavLink>
                        </div>
                    ))}
                </div>
            )
            : (<div className={`${stylesDeuda.Relleno} ${stylesDeuda.Deuda}`}>
                <Coins size={150} strokeWidth={1.3} color="var(--azul-500)" />
                <HandCoins size={150} strokeWidth={1.3} color="var(--azul-500)" />
            </div>)}
            <div className={stylesDeuda.Item}>
                {loading ? (
                    <Cargando />
                ) : error ? (
                    <MensajeError msg={error.message} errorCode={error.status} />
                ) : Array.isArray(deudaPersonal) ? (
                    <div className={stylesDeuda.Deudas}>
                        {deudaPersonal.map((deuda) => (
                        <div className={stylesDeuda.Deuda} key={deuda.id_deuda}>
                            <div className={stylesDeuda.Detalles}>
                                <p><b>Usuario:</b> {deuda.usuario_nombre} ({deuda.usuario_usuario})</p>
                                <p><b>Saldo pendiente:</b> {formatMoney(deuda.saldo)}</p>
                                <p><b>Total original:</b> {formatMoney(deuda.total)}</p>
                                <p><b>Estado:</b> {deuda.estado}</p>
                                <p><b>Observaciones:</b> {deuda.observaciones}</p>
                                <p><b>Fecha:</b> {formatoFecha(deuda.fecha)}</p>
                            </div>
                            <NavLink 
                                to={`/deudas/${deuda.id_deuda}`} 
                                className={stylesDeuda.Boton}
                            >
                                <i className='bx bxs-info-circle'></i>
                                Detalles
                            </NavLink>
                        </div>
                        ))}
                    </div>
                ) : deudaPersonal?.detail ? (
                    <p>{deudaPersonal.detail}</p>
                ) : (
                    <p>No se encontraron resultados.</p>
                )}

            </div>
        </main>
    )
}
