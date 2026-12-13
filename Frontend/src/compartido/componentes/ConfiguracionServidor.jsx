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
 *
 * - Con `cambiar` (panel de administración): guardar y restablecer pasan por esa función
 *   asíncrona, que valida y guarda; si lanza un error se muestra y no cambia nada.
 * - Sin `cambiar` y con `obligatorio`: primer inicio de una instalación sin ningún servidor;
 *   guarda directamente y no se puede cerrar sin guardar.
 */
export default function ConfiguracionServidor({ alCerrar, alGuardar, obligatorio = false, cambiar }) {
    const [url, setUrl] = useState(() => obtenerUrlBackend());
    const [ocupado, setOcupado] = useState(null); // "probando" | "guardando" | null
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
        setOcupado("probando");
        setResultado(await probarConexion(url));
        setOcupado(null);
    };

    /** Aplica el cambio: con `cambiar` (validado y asíncrono) o directo en el primer inicio. */
    const aplicar = async ({ predeterminado }) => {
        setError(null);
        setResultado(null);
        setOcupado("guardando");
        try {
            let guardada;
            if (cambiar) {
                guardada = (await cambiar({ url, predeterminado }))?.url;
            } else if (predeterminado) {
                restablecerUrlBackend();
                guardada = urlCompilada;
            } else {
                guardada = guardarUrlBackend(url);
            }
            notificar(predeterminado ? "Se restableció el servidor predeterminado" : "Servidor guardado");
            alGuardar?.(guardada);
            alCerrar?.();
        } catch (excepcion) {
            setError(excepcion.message);
        } finally {
            setOcupado(null);
        }
    };

    const guardar = (evento) => {
        evento.preventDefault();
        aplicar({ predeterminado: false });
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
            bloqueado={Boolean(ocupado)}
            sinCerrar={obligatorio}
            pie={
                <>
                    {urlCompilada && usaUrlPersonalizada() && (
                        <button
                            type="button"
                            className={ui.boton}
                            onClick={() => aplicar({ predeterminado: true })}
                            disabled={Boolean(ocupado)}
                        >
                            Usar el predeterminado
                        </button>
                    )}
                    <button type="button" className={ui.boton} onClick={probar} disabled={Boolean(ocupado) || !urlValida}>
                        {ocupado === "probando" ? "Probando..." : "Probar conexión"}
                    </button>
                    <button type="submit" form="formularioServidor" className={`${ui.boton} ${ui.primario}`} disabled={Boolean(ocupado)}>
                        {ocupado === "guardando" ? "Comprobando..." : "Guardar"}
                    </button>
                </>
            }
        >
            <form id="formularioServidor" className={ui.formulario} onSubmit={guardar} noValidate>
                <p className={ui.aviso}>
                    {cambiar
                        ? "Antes de guardar se comprueba que en esa dirección responda el servidor de la Cigarrería. Si no responde, se sigue usando el actual."
                        : "Escribe la dirección que te dio el administrador. El equipo debe estar conectado a Tailscale."}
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
                        {urlCompilada && ` Predeterminado: ${urlCompilada}`}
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
