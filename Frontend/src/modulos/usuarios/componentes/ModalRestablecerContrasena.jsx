import { useState } from "react";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";

/** Restablecer la contraseña de otro usuario (solo administrador). */
export default function ModalRestablecerContrasena({ usuario, alGuardar, alCerrar }) {
    const [nueva, setNueva] = useState("");
    const [forzarCambio, setForzarCambio] = useState(true);
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    const enviar = async (evento) => {
        evento.preventDefault();
        setError("");
        if (nueva && nueva.length < 8) return setError("Mínimo 8 caracteres (o déjala vacía para usar el usuario).");
        setGuardando(true);
        try {
            await alGuardar({ ...(nueva ? { nueva_contrasena: nueva } : {}), forzar_cambio: forzarCambio });
        } catch (fallo) {
            setError(fallo?.message || "No se pudo restablecer la contraseña.");
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal
            titulo="Restablecer contraseña"
            subtitulo={`${usuario.nombre} (${usuario.usuario})`}
            alCerrar={alCerrar}
            bloqueado={guardando}
            ancho="pequeno"
            pie={
                <>
                    <button type="button" className={ui.boton} onClick={alCerrar} disabled={guardando}>
                        Cancelar
                    </button>
                    <button type="submit" form="formularioRestablecer" className={`${ui.boton} ${ui.peligro}`} disabled={guardando}>
                        {guardando ? "Guardando..." : "Restablecer"}
                    </button>
                </>
            }
        >
            <form id="formularioRestablecer" className={ui.formulario} onSubmit={enviar} noValidate>
                <label className={ui.campo}>
                    Nueva contraseña (opcional)
                    <input type="password" value={nueva} onChange={(e) => setNueva(e.target.value)} autoComplete="new-password" autoFocus />
                    <span className={ui.ayuda}>Si la dejas vacía, la contraseña pasa a ser el usuario: {usuario.usuario}</span>
                </label>
                <label className={ui.interruptor}>
                    <input type="checkbox" checked={forzarCambio} onChange={(e) => setForzarCambio(e.target.checked)} />
                    <span className={ui.pista} />
                    <span className={ui.textoInterruptor}>Pedir cambio de contraseña en el próximo ingreso</span>
                </label>
                {error && (
                    <p className={ui.errorGeneral} role="alert">
                        {error}
                    </p>
                )}
            </form>
        </Modal>
    );
}
