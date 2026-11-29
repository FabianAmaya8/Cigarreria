import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import styles from "@/modulos/usuarios/estilos/Usuarios.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import FormularioUsuario from "@/modulos/usuarios/componentes/FormularioUsuario";
import ModalRestablecerContrasena from "@/modulos/usuarios/componentes/ModalRestablecerContrasena";
import ModalEliminarUsuario from "@/modulos/usuarios/componentes/ModalEliminarUsuario";
import { useGestionUsuarios, useUsuario } from "@/modulos/usuarios/hooks/useUsuarios";
import useDeudasUsuario from "@/modulos/deudas/hooks/useDeudasUsuario";
import { obtenerDetalleDeuda } from "@/modulos/deudas/servicios/deudas.servicio";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { nombreRol } from "@/modulos/usuarios/utilidades/usuarios.utilidades";
import { formatMoney } from "@/compartido/utilidades/formato";
import { formatoFecha, formatoFechaHora, marcaTiempo } from "@/compartido/utilidades/fechas";
import { confirmar, notificar } from "@/compartido/utilidades/notificaciones";

/**
 * Ficha del usuario (decisión E3). Para un cliente: deudas pendientes con su saldo
 * total, historial de abonos de esas deudas y acceso directo a registrar un abono.
 */
export default function PaginaUsuarioDetalle() {
    const { idUsuario } = useParams();
    const navigate = useNavigate();
    const { user } = useSesion();
    const esAdmin = user?.rol === 1;
    const { data: usuario, isLoading, error } = useUsuario(idUsuario);
    const { actualizar, restablecer } = useGestionUsuarios();

    const [modal, setModal] = useState(null); // "editar" | "contrasena" | "eliminar"

    const esCliente = usuario?.rol === 3;
    const deudasQuery = useDeudasUsuario(esCliente ? usuario.id_usuario : null);
    const deudas = useMemo(() => deudasQuery.data || [], [deudasQuery.data]);

    // Historial de abonos de las deudas pendientes (cada deuda trae sus abonos).
    const detalles = useQueries({
        queries: deudas.map((deuda) => ({
            queryKey: llaves.deudas.detalle(deuda.id_deuda),
            queryFn: () => obtenerDetalleDeuda(deuda.id_deuda),
            staleTime: 1000 * 60,
        })),
    });
    const abonos = detalles
        .flatMap((consulta) => (consulta.data?.abonos || []).map((abono) => ({ ...abono, id_deuda: consulta.data.id_deuda })))
        .sort((a, b) => marcaTiempo(b.fecha) - marcaTiempo(a.fecha));
    const cargandoAbonos = detalles.some((consulta) => consulta.isLoading);

    if (isLoading) return <Cargando />;
    if (error) return <MensajeError msg={error.estado === 403 ? "Solo puedes ver clientes." : error.message} />;
    if (!usuario) return null;

    const saldoTotal = deudas.reduce((suma, deuda) => suma + Number(deuda.saldo || 0), 0);
    const puedeAdministrar = esAdmin || esCliente;
    const esUnoMismo = usuario.id_usuario === user?.id;

    const guardarDatos = async (datos) => {
        await actualizar({ id: usuario.id_usuario, datos });
        setModal(null);
        notificar("Datos actualizados");
    };

    const cambiarEstado = async () => {
        const activar = !usuario.activo;
        const seguro = await confirmar({
            titulo: activar ? `¿Activar a ${usuario.usuario}?` : `¿Desactivar a ${usuario.usuario}?`,
            texto: activar ? "Podrá volver a iniciar sesión." : "No podrá iniciar sesión hasta que lo actives.",
            textoConfirmar: activar ? "Activar" : "Desactivar",
            peligroso: !activar,
        });
        if (!seguro) return;
        try {
            await actualizar({ id: usuario.id_usuario, datos: { activo: activar } });
            notificar(activar ? "Usuario activado" : "Usuario desactivado");
        } catch (fallo) {
            notificar(fallo?.message || "No se pudo cambiar el estado", "error");
        }
    };

    const guardarContrasena = async (datos) => {
        await restablecer({ id: usuario.id_usuario, datos });
        setModal(null);
        notificar("Contraseña restablecida");
    };

    const alTerminarEliminacion = (resultado, detalle) => {
        setModal(null);
        notificar(detalle || (resultado === "desactivado" ? "Usuario desactivado" : "Usuario eliminado"));
        if (resultado !== "desactivado") navigate("/usuarios");
    };

    return (
        <main className={`${styles.contenedor} ${styles.ficha}`}>
            <section className={styles.resumen}>
                <div className={`${styles.avatar} ${styles.avatarGrande}`}>
                    <ImagenPrevia src={usuario.imagen} alt={usuario.nombre} fallback={<i className="bx bx-user" />} />
                </div>
                <div className={styles.datos}>
                    <h2>{usuario.nombre}</h2>
                    <span>@{usuario.usuario}</span>
                    <span>{usuario.correo || "Sin correo"}</span>
                    <div className={styles.etiquetas}>
                        <Etiqueta tipo="info">{nombreRol(usuario.rol)}</Etiqueta>
                        <Etiqueta tipo={usuario.activo ? "exito" : "neutro"}>{usuario.activo ? "Activo" : "Inactivo"}</Etiqueta>
                        {usuario.debe_cambiar_contrasena && <Etiqueta tipo="aviso">Debe cambiar contraseña</Etiqueta>}
                    </div>
                </div>
                {esCliente && (
                    <div className={styles.saldo}>
                        <span>Saldo pendiente</span>
                        <strong>{formatMoney(saldoTotal)}</strong>
                    </div>
                )}
                {puedeAdministrar && (
                    <div className={ui.grupoBotones}>
                        <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={() => setModal("editar")}>
                            <i className="bx bx-edit" aria-hidden="true" />
                            Editar
                        </button>
                        {!esUnoMismo && (
                            <button type="button" className={ui.boton} onClick={cambiarEstado}>
                                <i className={`bx ${usuario.activo ? "bx-user-x" : "bx-user-check"}`} aria-hidden="true" />
                                {usuario.activo ? "Desactivar" : "Activar"}
                            </button>
                        )}
                        {esAdmin && (
                            <button type="button" className={ui.boton} onClick={() => setModal("contrasena")}>
                                <i className="bx bx-key" aria-hidden="true" />
                                Restablecer contraseña
                            </button>
                        )}
                        {esAdmin && !esUnoMismo && (
                            <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={() => setModal("eliminar")}>
                                <i className="bx bx-trash" aria-hidden="true" />
                                Eliminar
                            </button>
                        )}
                    </div>
                )}
            </section>

            {esCliente && (
                <section className={styles.seccion}>
                    <header>
                        <h3>Deudas pendientes</h3>
                        <Link className={ui.boton} to="/pos">
                            <i className="bx bx-cart" aria-hidden="true" />
                            Nueva deuda en el POS
                        </Link>
                    </header>
                    {deudasQuery.isLoading && <Cargando />}
                    {deudasQuery.error && <MensajeError msg={deudasQuery.error.message} />}
                    {!deudasQuery.isLoading && deudas.length === 0 && (
                        <EstadoVacio icono="bx bx-check-circle" titulo="Sin deudas pendientes" />
                    )}
                    {deudas.map((deuda) => (
                        <article key={deuda.id_deuda} className={styles.deuda}>
                            <div>
                                <strong>Deuda #{deuda.id_deuda}</strong>
                                <small>
                                    {formatoFecha(deuda.fecha)} · total original {formatMoney(deuda.total)}
                                </small>
                            </div>
                            <div>
                                <strong>{formatMoney(deuda.saldo)}</strong>
                                <small>{deuda.estado === "parcial" ? "Con abonos" : "Sin abonos"}</small>
                            </div>
                            <Link className={`${ui.boton} ${ui.primario} ${ui.pequeno}`} to={`/deudas/${deuda.id_deuda}`}>
                                <i className="bx bx-money" aria-hidden="true" />
                                Registrar abono
                            </Link>
                        </article>
                    ))}
                </section>
            )}

            {esCliente && deudas.length > 0 && (
                <section className={styles.seccion}>
                    <header>
                        <h3>Historial de abonos</h3>
                    </header>
                    {cargandoAbonos && <Cargando />}
                    {!cargandoAbonos && abonos.length === 0 && <p className={ui.ayuda}>Aún no hay abonos en estas deudas.</p>}
                    {abonos.length > 0 && (
                        <ul className={styles.abonos}>
                            {abonos.map((abono) => (
                                <li key={abono.id_pago}>
                                    <span>
                                        {formatoFechaHora(abono.fecha)} · {abono.tipo === "vuelto" ? "Vueltas en efectivo" : abono.metodo}
                                        <small> · deuda #{abono.id_deuda}{abono.usuario_nombre ? ` · ${abono.usuario_nombre}` : ""}</small>
                                    </span>
                                    <strong>
                                        {abono.tipo === "vuelto" ? "−" : ""}
                                        {formatMoney(abono.monto)}
                                    </strong>
                                </li>
                            ))}
                        </ul>
                    )}
                    <p className={ui.ayuda}>Incluye los abonos de las deudas que siguen pendientes.</p>
                </section>
            )}

            {modal === "editar" && (
                <FormularioUsuario usuario={usuario} esAdmin={esAdmin} alGuardar={guardarDatos} alCerrar={() => setModal(null)} />
            )}
            {modal === "contrasena" && (
                <ModalRestablecerContrasena usuario={usuario} alGuardar={guardarContrasena} alCerrar={() => setModal(null)} />
            )}
            {modal === "eliminar" && (
                <ModalEliminarUsuario usuario={usuario} alCerrar={() => setModal(null)} alTerminar={alTerminarEliminacion} />
            )}
        </main>
    );
}
