import { useEffect, useState } from "react";
import router from "@/app/router";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import { esTauri } from "@/compartido/utilidades/plataforma";
import { useActualizaciones } from "@/modulos/actualizaciones/hooks/useActualizaciones";
import { URL_DESCARGAS, abrirEnNavegador } from "@/modulos/actualizaciones/servicios/actualizaciones.servicio";
import { esRutaDeVenta, modoVisible, textoProgreso } from "@/modulos/actualizaciones/utilidades/presentacion";
import styles from "@/modulos/actualizaciones/estilos/Actualizaciones.module.scss";

const DESCRIPCION = {
    opcional: "Puedes actualizar cuando quieras.",
    recomendada: "Se recomienda actualizar.",
    obligatoria: "Esta actualización es obligatoria.",
};

function useEnVenta() {
    const [enVenta, setEnVenta] = useState(() => esRutaDeVenta(router.state.location.pathname));
    useEffect(() => router.subscribe((estado) => setEnVenta(esRutaDeVenta(estado.location.pathname))), []);
    return enVenta;
}

function Gestor() {
    const { actualizacion, instalacion, omitida, pospuesta, avisoCerrado, instalar, omitir, posponer, cerrarAviso } =
        useActualizaciones();
    const enVenta = useEnVenta();
    const [dialogoAbierto, setDialogoAbierto] = useState(false);

    const modo = modoVisible({ actualizacion, enVenta, omitida, pospuesta, avisoCerrado, dialogoAbierto });
    if (modo === "ninguno") return null;

    const { version, versionActual, notas, politica, tipo } = actualizacion;
    const obligatoria = politica === "obligatoria";
    const bloqueante = modo === "bloqueo";
    const ocupado = instalacion.estado === "descargando";

    if (modo === "aviso") {
        return (
            <aside className={`${styles.aviso} ${obligatoria ? styles.avisoObligatorio : ""}`} role="status">
                <i className="bx bx-download" aria-hidden="true" />
                <div className={styles.textoAviso}>
                    <strong>Versión {version} disponible</strong>
                    <span>{obligatoria && enVenta ? "Obligatoria: se pedirá al salir del POS." : DESCRIPCION[politica]}</span>
                </div>
                <div className={styles.accionesAviso}>
                    <button type="button" className={`${ui.boton} ${ui.primario} ${ui.pequeno}`} onClick={() => setDialogoAbierto(true)}>
                        Ver
                    </button>
                    {politica === "opcional" && (
                        <button type="button" className={`${ui.boton} ${ui.pequeno}`} onClick={omitir}>
                            No recordar
                        </button>
                    )}
                    {!obligatoria && (
                        <button type="button" className={styles.cerrarAviso} onClick={cerrarAviso} aria-label="Cerrar aviso">
                            <i className="bx bx-x" aria-hidden="true" />
                        </button>
                    )}
                </div>
            </aside>
        );
    }

    const cerrar = () => {
        if (bloqueante || ocupado) return;
        setDialogoAbierto(false);
        if (!obligatoria) posponer();
    };

    let estado = null;
    if (ocupado) {
        estado = <p className={styles.progreso}>{tipo === "android" ? "Abriendo la descarga…" : textoProgreso(instalacion.progreso)}</p>;
    } else if (instalacion.estado === "abierta") {
        estado = (
            <p className={ui.aviso}>
                Se abrió la descarga en el navegador. Cuando termine, ábrela y pulsa <strong>Actualizar</strong>. Tus datos se
                conservan. Si Android lo pide, permite instalar apps de esta fuente.
            </p>
        );
    } else if (instalacion.estado === "terminada") {
        estado = <p className={styles.progreso}>Reiniciando…</p>;
    } else if (instalacion.estado === "error") {
        estado = (
            <p className={ui.errorGeneral}>
                No se pudo actualizar: {instalacion.error}. Puedes reintentar o descargarla desde la web.
            </p>
        );
    }

    return (
        <Modal
            titulo={obligatoria ? "Actualización obligatoria" : "Nueva versión disponible"}
            subtitulo={versionActual ? `Tienes la ${versionActual}; la nueva es la ${version}.` : `Versión ${version}`}
            alCerrar={cerrar}
            sinCerrar={bloqueante}
            bloqueado={ocupado}
            ancho="pequeno"
            pie={
                <>
                    {instalacion.estado === "error" && (
                        <button type="button" className={ui.boton} onClick={() => abrirEnNavegador(URL_DESCARGAS).catch(() => {})}>
                            Descargar desde la web
                        </button>
                    )}
                    {!bloqueante && (
                        <button type="button" className={ui.boton} onClick={cerrar} disabled={ocupado}>
                            Más tarde
                        </button>
                    )}
                    <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={instalar} disabled={ocupado}>
                        {instalacion.estado === "error"
                            ? "Reintentar"
                            : instalacion.estado === "abierta"
                              ? "Abrir la descarga otra vez"
                              : obligatoria
                                ? "Actualizar"
                                : "Actualizar ahora"}
                    </button>
                </>
            }
        >
            <div className={styles.contenido}>
                <p>{DESCRIPCION[politica]}{tipo === "escritorio" && " La app se cerrará y volverá a abrirse sola; tus datos se conservan."}</p>
                {notas && <div className={styles.notas}>{notas}</div>}
                {estado}
            </div>
        </Modal>
    );
}

/** Aviso, diálogo o bloqueo de actualizaciones. Solo existe dentro de la app instalada (Tauri). */
export default function GestorActualizaciones() {
    return esTauri() ? <Gestor /> : null;
}
