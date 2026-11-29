import { useState } from "react";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { cambiarContrasena, obtenerPerfil } from "@/modulos/perfil/servicios/perfil.servicio";
import { confirmar, notificar } from "@/compartido/utilidades/notificaciones";

/**
 * Pantalla bloqueante de cambio de contraseña (decisión E4). Aparece en el primer
 * ingreso (contraseña inicial = usuario) o cuando el backend responde
 * PASSWORD_CHANGE_REQUIRED. Solo permite cambiar la contraseña o cerrar sesión;
 * al terminar sugiere agregar un correo si la cuenta no tiene.
 */
export default function CambioContrasenaObligatorio() {
    const { isAuthenticated, cambioContrasenaRequerido, exigirCambioContrasena, logout, user } = useSesion();
    const [form, setForm] = useState({ actual: "", nueva: "", confirmar: "" });
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    if (!isAuthenticated || !cambioContrasenaRequerido) return null;

    const cambiar = (evento) => setForm((previo) => ({ ...previo, [evento.target.name]: evento.target.value }));

    const enviar = async (evento) => {
        evento.preventDefault();
        setError("");
        if (form.nueva.length < 8) return setError("La nueva contraseña debe tener al menos 8 caracteres.");
        if (form.nueva !== form.confirmar) return setError("Las contraseñas nuevas no coinciden.");
        if (user?.usuario && form.nueva.trim().toLowerCase() === String(user.usuario).toLowerCase()) {
            return setError("La nueva contraseña no puede ser igual a tu usuario.");
        }

        setGuardando(true);
        try {
            await cambiarContrasena({ actual: form.actual, nueva: form.nueva });
            exigirCambioContrasena(false);
            setForm({ actual: "", nueva: "", confirmar: "" });
            notificar("Contraseña actualizada");
            // Sugerencia de correo (opcional, nunca bloquea).
            const perfil = await obtenerPerfil().catch(() => null);
            if (perfil && !perfil.correo) {
                const agregar = await confirmar({
                    icono: "info",
                    titulo: "Agrega un correo",
                    texto: "Tu cuenta no tiene correo. Puedes agregarlo desde tu perfil.",
                    textoConfirmar: "Ir a mi perfil",
                    textoCancelar: "Ahora no",
                });
                if (agregar) window.location.assign("/perfil");
            }
        } catch (fallo) {
            setError(fallo?.message || "No se pudo cambiar la contraseña.");
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Modal
            titulo="Cambia tu contraseña"
            subtitulo="Por seguridad debes elegir una contraseña nueva para continuar."
            alCerrar={() => {}}
            sinCerrar
            bloqueado={guardando}
            ancho="pequeno"
            pie={
                <>
                    <button type="button" className={ui.boton} onClick={logout} disabled={guardando}>
                        Cerrar sesión
                    </button>
                    <button type="submit" form="formularioCambioContrasena" className={`${ui.boton} ${ui.primario}`} disabled={guardando}>
                        {guardando ? "Guardando..." : "Cambiar contraseña"}
                    </button>
                </>
            }
        >
            <form id="formularioCambioContrasena" className={ui.formulario} onSubmit={enviar} noValidate>
                <p className={ui.aviso}>Si es tu primer ingreso, tu contraseña actual es tu nombre de usuario.</p>
                <label className={ui.campo}>
                    Contraseña actual
                    <input type="password" name="actual" value={form.actual} onChange={cambiar} autoComplete="current-password" autoFocus />
                </label>
                <label className={ui.campo}>
                    Nueva contraseña (mínimo 8 caracteres)
                    <input type="password" name="nueva" value={form.nueva} onChange={cambiar} autoComplete="new-password" />
                </label>
                <label className={ui.campo}>
                    Repite la nueva contraseña
                    <input type="password" name="confirmar" value={form.confirmar} onChange={cambiar} autoComplete="new-password" />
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
