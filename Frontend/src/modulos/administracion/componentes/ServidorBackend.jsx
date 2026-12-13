import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import ui from "@/compartido/ui/controles.module.scss";
import styles from "@/modulos/administracion/estilos/Administracion.module.scss";
import stylesInicio from "@/modulos/inicio/estilos/Inicio.module.scss";
import ConfiguracionServidor from "@/compartido/componentes/ConfiguracionServidor";
import { obtenerUrlBackend, obtenerUrlCompilada, usaUrlPersonalizada } from "@/compartido/servicios/urlBase";
import { esTauri } from "@/compartido/utilidades/plataforma";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { cambiarServidor } from "@/modulos/administracion/servicios/servidor.servicio";

/**
 * Servidor del backend en el panel de administración (solo rol 1).
 * En la app instalada se puede cambiar (p. ej. entre producción y desarrollo); en la web solo se
 * muestra, porque allí la dirección la fija el despliegue.
 */
export default function ServidorBackend() {
    const { user, token, logout } = useSesion();
    const queryClient = useQueryClient();
    const [editando, setEditando] = useState(false);
    const [urlActual, setUrlActual] = useState(() => obtenerUrlBackend());
    // true si el nuevo servidor no reconoce la sesión: se cierra después del aviso del diálogo.
    const requiereIniciarSesion = useRef(false);

    if (user?.rol !== 1) return null;

    const appInstalada = esTauri();
    const urlCompilada = obtenerUrlCompilada();
    const personalizada = usaUrlPersonalizada();

    const cambiar = async (datos) => {
        const resultado = await cambiarServidor({ ...datos, token });
        // Los datos en caché son del servidor anterior.
        await queryClient.cancelQueries();
        queryClient.clear();
        requiereIniciarSesion.current = !resultado.sesionValida;
        return resultado;
    };

    const alGuardar = () => {
        setUrlActual(obtenerUrlBackend());
        if (!requiereIniciarSesion.current) return;
        // El nuevo servidor no conoce esta sesión (otra base de datos o clave): hay que entrar allí.
        // Como al cerrar sesión normalmente, la ruta privada lleva al inicio, que ofrece «Iniciar sesión».
        requiereIniciarSesion.current = false;
        logout();
        Swal.fire({
            title: "Servidor cambiado",
            text: "Inicia sesión en el nuevo servidor.",
            icon: "info",
            confirmButtonText: "Aceptar",
            confirmButtonColor: "var(--btn-primary-bg)",
        });
    };

    return (
        <section className={stylesInicio.tareasSection}>
            <h2 className={stylesInicio.sectionTitle}>Sistema</h2>
            <article className={styles.servidor} aria-labelledby="tituloServidor">
                <div className={stylesInicio.tareaIconWrapper}>
                    <i className="bx bx-server" aria-hidden="true"></i>
                </div>
                <h3 id="tituloServidor" className={stylesInicio.tareaTitle}>
                    Servidor
                </h3>
                <dl className={styles.servidorDatos}>
                    <div>
                        <dt>En uso</dt>
                        <dd>{urlActual || "sin configurar"}</dd>
                    </div>
                    {appInstalada && urlCompilada && (
                        <div>
                            <dt>Predeterminado</dt>
                            <dd>
                                {urlCompilada}
                                {!personalizada && <span className={styles.servidorEtiqueta}>en uso</span>}
                            </dd>
                        </div>
                    )}
                </dl>
                {appInstalada ? (
                    <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={() => setEditando(true)}>
                        <i className="bx bx-edit-alt" aria-hidden="true"></i> Cambiar servidor
                    </button>
                ) : (
                    <p className={stylesInicio.tareaDescription}>
                        En la versión web la dirección del servidor la fija el despliegue.
                    </p>
                )}
            </article>

            {editando && (
                <ConfiguracionServidor
                    cambiar={cambiar}
                    alCerrar={() => setEditando(false)}
                    alGuardar={alGuardar}
                />
            )}
        </section>
    );
}
