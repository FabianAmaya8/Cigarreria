import { useState } from "react";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import { notificar } from "@/compartido/utilidades/notificaciones";
import {
    guardarUrlBackend,
    normalizarUrlBackend,
    obtenerUrlBackend,
    obtenerUrlCompilada,
    probarConexion,
    restablecerUrlBackend,
    usaUrlPersonalizada,
} from "@/compartido/servicios/urlBase";

/**
 * Diálogo de la app instalada (Tauri) para indicar la dirección del backend.
 * Con `obligatorio` no se puede cerrar sin guardar (primer inicio sin servidor configurado).
 */
export default function ConfiguracionServidor({ alCerrar, alGuardar, obligatorio = false }) {
    const [url, setUrl] = useState(() => obtenerUrlBackend());
    const [probando, setProbando] = useState(false);
    const [resultado, setResultado] = useState(null);
    const [error, setError] = useState(null);
    const urlCompilada = obtenerUrlCompilada();

    const cambiarUrl = (evento) => {
        setUrl(evento.target.value);
        setResultado(null);
        setError(null);
    };

    const probar = async () => {
        setError(null);
        setProbando(true);
        setResultado(await probarConexion(url));
        setProbando(false);
    };

    const guardar = (evento) => {
        evento.preventDefault();
        try {
            const guardada = guardarUrlBackend(url);
            notificar("Servidor guardado");
            alGuardar?.(guardada);
            alCerrar?.();
        } catch (excepcion) {
            setError(excepcion.message);
        }
    };

    const restablecer = () => {
        restablecerUrlBackend();
        setUrl(urlCompilada);
        setResultado(null);
        setError(null);
        notificar("Se restableció el servidor predeterminado");
        alGuardar?.(urlCompilada);
    };

    let urlValida = true;
    try {
        normalizarUrlBackend(url);
    } catch {
        urlValida = false;
    }

    return (
        <Modal
            titulo="Configurar servidor"
            subtitulo="Dirección del servidor de Cigarrería JJ"
            alCerrar={alCerrar}
            bloqueado={probando}
            sinCerrar={obligatorio}
            pie={
                <>
                    {urlCompilada && usaUrlPersonalizada() && (
                        <button type="button" className={ui.boton} onClick={restablecer} disabled={probando}>
                            Restablecer
                        </button>
                    )}
                    <button type="button" className={ui.boton} onClick={probar} disabled={probando || !urlValida}>
                        {probando ? "Probando..." : "Probar conexión"}
                    </button>
                    <button type="submit" form="formularioServidor" className={`${ui.boton} ${ui.primario}`} disabled={probando}>
                        Guardar
                    </button>
                </>
            }
        >
            <form id="formularioServidor" className={ui.formulario} onSubmit={guardar} noValidate>
                <p className={ui.aviso}>
                    Escribe la dirección que te dio el administrador. El equipo debe estar conectado a Tailscale.
                </p>
                <label className={ui.campo}>
                    Dirección del servidor
                    <input
                        type="url"
                        value={url}
                        onChange={cambiarUrl}
                        placeholder="https://servidor.ejemplo.ts.net"
                        autoComplete="off"
                        spellCheck={false}
                        autoFocus
                    />
                    <span className={ui.ayuda}>
                        Incluye http:// o https:// y el puerto si hace falta (por ejemplo :8000).
                        En Android se necesita https://.
                    </span>
                </label>
                {resultado && (
                    <p className={resultado.ok ? ui.aviso : ui.errorGeneral} role="status">
                        {resultado.mensaje}
                    </p>
                )}
                {error && (
                    <p className={ui.errorGeneral} role="alert">
                        {error}
                    </p>
                )}
            </form>
        </Modal>
    );
}
