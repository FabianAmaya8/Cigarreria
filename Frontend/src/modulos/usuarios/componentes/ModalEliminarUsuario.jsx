import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerAsociaciones } from "@/modulos/usuarios/servicios/usuarios.servicio";
import { useClientes, useGestionUsuarios } from "@/modulos/usuarios/hooks/useUsuarios";
import { confirmar } from "@/compartido/utilidades/notificaciones";
import { formatMoney } from "@/compartido/utilidades/formato";

/**
 * Eliminar un usuario (decisión E2, solo administrador).
 * - Sin registros asociados: se elimina.
 * - Con registros: se muestran y, si es un cliente duplicado, sus deudas pasan al
 *   cliente real (fusión). Si después le quedan otros registros, se desactiva.
 * - También se puede simplemente desactivar.
 * `alTerminar(resultado)` recibe "eliminado", "desactivado" o "fusionado".
 */
export default function ModalEliminarUsuario({ usuario, alCerrar, alTerminar }) {
    const { eliminar, fusionar, actualizar } = useGestionUsuarios();
    const { data: clientes = [] } = useClientes();
    const { data: asociaciones, isLoading, error } = useQuery({
        queryKey: [...llaves.usuarios.detalle(usuario.id_usuario), "asociaciones"],
        queryFn: () => obtenerAsociaciones(usuario.id_usuario),
        staleTime: 0,
    });

    const [destino, setDestino] = useState("");
    const [errorAccion, setErrorAccion] = useState("");
    const [trabajando, setTrabajando] = useState(false);

    const ejecutar = async (accion) => {
        setErrorAccion("");
        setTrabajando(true);
        try {
            await accion();
        } catch (fallo) {
            setErrorAccion(fallo?.message || "No se pudo completar la acción.");
        } finally {
            setTrabajando(false);
        }
    };

    const eliminarDefinitivo = () =>
        ejecutar(async () => {
            const seguro = await confirmar({
                titulo: `¿Eliminar a ${usuario.usuario}?`,
                texto: "Esta acción no se puede deshacer.",
                textoConfirmar: "Eliminar",
                peligroso: true,
            });
            if (!seguro) return;
            await eliminar(usuario.id_usuario);
            alTerminar("eliminado");
        });

    const fusionarDuplicado = () =>
        ejecutar(async () => {
            const real = clientes.find((c) => String(c.id_usuario) === destino);
            if (!real) throw new Error("Elige el cliente real.");
            const seguro = await confirmar({
                titulo: "¿Fusionar el cliente duplicado?",
                html: `Las deudas de <b>${usuario.usuario}</b> pasarán a <b>${real.usuario}</b>. Luego <b>${usuario.usuario}</b> se elimina, o se desactiva si tiene otros registros. No se puede deshacer.`,
                textoConfirmar: "Fusionar",
                peligroso: true,
            });
            if (!seguro) return;
            const respuesta = await fusionar({ id: usuario.id_usuario, idDestino: real.id_usuario });
            alTerminar(respuesta?.resultado === "eliminado" ? "fusionado" : "desactivado", respuesta?.detail);
        });

    const desactivar = () =>
        ejecutar(async () => {
            await actualizar({ id: usuario.id_usuario, datos: { activo: false } });
            alTerminar("desactivado");
        });

    const esCliente = usuario.rol === 3;
    const candidatos = clientes.filter((c) => c.id_usuario !== usuario.id_usuario);

    return (
        <Modal
            titulo={`Eliminar a ${usuario.usuario}`}
            subtitulo={usuario.nombre}
            alCerrar={alCerrar}
            bloqueado={trabajando}
            pie={
                <button type="button" className={ui.boton} onClick={alCerrar} disabled={trabajando}>
                    Cancelar
                </button>
            }
        >
            {isLoading && <Cargando />}
            {error && <MensajeError msg={error.message} />}

            {asociaciones && (
                <div className={ui.formulario}>
                    {asociaciones.puede_eliminar ? (
                        <>
                            <p className={ui.aviso}>No tiene registros asociados: se puede eliminar definitivamente.</p>
                            <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={eliminarDefinitivo} disabled={trabajando}>
                                <i className="bx bx-trash" aria-hidden="true" />
                                Eliminar definitivamente
                            </button>
                        </>
                    ) : (
                        <>
                            <p className={ui.errorGeneral}>
                                No se puede eliminar: tiene registros asociados
                                {asociaciones.deudas_pendientes > 0 &&
                                    ` (${asociaciones.deudas_pendientes} deuda(s) pendiente(s) por ${formatMoney(asociaciones.saldo_pendiente)})`}
                                .
                            </p>
                            <ul className={ui.ayuda}>
                                {asociaciones.registros.map((registro) => (
                                    <li key={`${registro.tabla}-${registro.columna}`}>
                                        {registro.descripcion}: <b>{registro.cantidad}</b>
                                    </li>
                                ))}
                            </ul>

                            {esCliente && (
                                <fieldset className={`${ui.tarjeta} ${ui.formulario}`} style={{ padding: "var(--space-md)" }}>
                                    <legend className={ui.ayuda}>¿Es un cliente duplicado o creado por error?</legend>
                                    <label className={ui.campo}>
                                        Cliente real que recibe sus deudas
                                        <select value={destino} onChange={(e) => setDestino(e.target.value)}>
                                            <option value="">Elegir cliente...</option>
                                            {candidatos.map((c) => (
                                                <option key={c.id_usuario} value={c.id_usuario}>
                                                    {c.nombre} ({c.usuario})
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <span className={ui.ayuda}>
                                        {asociaciones.solo_deudas_como_cliente
                                            ? "Después de pasar las deudas no le quedará nada asociado y se eliminará."
                                            : "Tiene otros registros: después de pasar las deudas quedará desactivado."}
                                    </span>
                                    <button
                                        type="button"
                                        className={`${ui.boton} ${ui.peligro}`}
                                        onClick={fusionarDuplicado}
                                        disabled={!destino || trabajando}
                                    >
                                        <i className="bx bx-git-merge" aria-hidden="true" />
                                        Pasar deudas y fusionar
                                    </button>
                                </fieldset>
                            )}

                            {usuario.activo && (
                                <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={desactivar} disabled={trabajando}>
                                    <i className="bx bx-user-x" aria-hidden="true" />
                                    Desactivar en su lugar
                                </button>
                            )}
                        </>
                    )}

                    {errorAccion && (
                        <p className={ui.errorGeneral} role="alert">
                            {errorAccion}
                        </p>
                    )}
                </div>
            )}
        </Modal>
    );
}
