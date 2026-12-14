import ui from "@/compartido/ui/controles.module.scss";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { Cargando } from "@/compartido/componentes/Cargando";
import useConexion from "@/compartido/hooks/useConexion";
import useOperacionesPendientes from "@/compartido/hooks/useOperacionesPendientes";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { formatoFechaHora } from "@/compartido/utilidades/fechas";
import { confirmar, notificar } from "@/compartido/utilidades/notificaciones";
import {
    ESTADOS,
    TIPOS,
    corregirOperacion,
    descartarOperacion,
    limpiarAplicadas,
    programarEnvio,
    reintentarOperacion,
    resolverConExistente,
} from "@/compartido/servicios/colaOperaciones";
import styles from "@/modulos/sincronizacion/estilos/Pendientes.module.scss";

const ETIQUETAS = {
    [ESTADOS.PENDIENTE]: { tipo: "aviso", texto: "Pendiente", icono: "bx bx-time-five" },
    [ESTADOS.ENVIANDO]: { tipo: "info", texto: "Enviando…", icono: "bx bx-loader-alt" },
    [ESTADOS.APLICADA]: { tipo: "exito", texto: "Sincronizada", icono: "bx bx-check" },
    [ESTADOS.CON_PROBLEMAS]: { tipo: "peligro", texto: "Con problemas", icono: "bx bx-error" },
};

const NOMBRES_CAMPOS = {
    nombre: "Nombre", nit: "NIT", telefono: "Teléfono", correo: "Correo", direccion: "Dirección",
    ciudad: "Ciudad", pais: "País", observaciones: "Observaciones", activo: "Activo",
    id_proveedor: "Proveedor", numero_factura: "N.º de factura", archivo_factura: "Factura",
    fecha_entrega: "Fecha de entrega", estado_pedido: "Estado del pedido",
};

function valorLegible(valor) {
    if (valor === null || valor === undefined || valor === "") return "(vacío)";
    if (typeof valor === "boolean") return valor ? "Sí" : "No";
    return String(valor);
}

/** Texto de la operación cuando la pantalla que la creó no dejó descripción. */
function resumen(operacion) {
    if (operacion.descripcion) return operacion.descripcion;
    const { tipo, datos = {}, objetivo } = operacion;
    if (tipo === "crear_proveedor") return `Proveedor «${datos.nombre || "sin nombre"}»`;
    if (tipo === "crear_compra") return `Compra con ${datos.detalles?.length || 0} producto(s)`;
    const campos = Object.keys(datos).map((c) => NOMBRES_CAMPOS[c] || c).join(", ");
    return `${tipo === "editar_proveedor" ? "Proveedor" : "Compra"} #${objetivo}: ${campos}`;
}

function DetalleConflicto({ operacion }) {
    const { campos = [], actuales = {} } = operacion.error?.detalle || {};
    const anteriores = operacion.valores_anteriores || {};
    return (
        <table className={styles.conflicto}>
            <thead>
                <tr><th>Campo</th><th>Cuando editaste</th><th>Ahora en el servidor</th><th>Tu cambio</th></tr>
            </thead>
            <tbody>
                {campos.map((campo) => (
                    <tr key={campo}>
                        <td>{NOMBRES_CAMPOS[campo] || campo}</td>
                        <td>{valorLegible(anteriores[campo])}</td>
                        <td>{valorLegible(actuales[campo])}</td>
                        <td>{campo in (operacion.datos || {}) ? valorLegible(operacion.datos[campo]) : "(sin cambio)"}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function AccionesProblema({ operacion, alDescartar }) {
    const codigo = operacion.error?.codigo;

    if (codigo === "PROVEEDOR_DUPLICADO") {
        const existente = operacion.error.detalle?.proveedor;
        return (
            <div className={ui.grupoBotones}>
                {existente && (
                    <button
                        type="button"
                        className={`${ui.boton} ${ui.primario}`}
                        onClick={() => resolverConExistente(operacion.id_local, existente)}
                    >
                        Usar «{existente.nombre}»
                    </button>
                )}
                <button
                    type="button"
                    className={ui.boton}
                    onClick={() => corregirOperacion(operacion.id_local, { datos: { ...operacion.datos, crear_de_todas_formas: true } })}
                >
                    Crear de todas formas
                </button>
                <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={alDescartar}>Descartar</button>
            </div>
        );
    }

    if (codigo === "CONFLICTO_EDICION") {
        const actuales = operacion.error.detalle?.actuales || {};
        // Aplicar mi cambio sobre lo actual: los valores anteriores pasan a ser los actuales.
        const anteriores = Object.fromEntries(
            Object.keys(operacion.valores_anteriores || {}).map((campo) => [campo, actuales[campo] ?? null]),
        );
        return (
            <div className={ui.grupoBotones}>
                <button
                    type="button"
                    className={`${ui.boton} ${ui.primario}`}
                    onClick={async () => {
                        if (await confirmar({
                            titulo: "Aplicar tu cambio",
                            texto: "Tus valores reemplazarán los que guardó otro dispositivo.",
                            textoConfirmar: "Aplicar mi cambio",
                        })) corregirOperacion(operacion.id_local, { valores_anteriores: anteriores });
                    }}
                >
                    Aplicar mi cambio
                </button>
                <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={alDescartar}>
                    Conservar lo del servidor
                </button>
            </div>
        );
    }

    return (
        <div className={ui.grupoBotones}>
            <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={() => reintentarOperacion(operacion.id_local)}>
                Reintentar
            </button>
            <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={alDescartar}>Descartar</button>
        </div>
    );
}

function TarjetaOperacion({ operacion, porId }) {
    const etiqueta = operacion.bloqueada
        ? { tipo: "neutro", texto: "Esperando a otra", icono: "bx bx-link" }
        : ETIQUETAS[operacion.estado];
    const dependencias = operacion.depende_de.map((d) => porId.get(d)).filter(Boolean);

    const descartar = async () => {
        const dependientes = [...porId.values()].filter(
            (o) => o.depende_de.includes(operacion.id_local) && o.estado !== ESTADOS.APLICADA,
        ).length;
        const ok = await confirmar({
            titulo: "Descartar la operación",
            texto:
                "No se enviará al servidor y no se podrá recuperar." +
                (dependientes ? ` También se descartarán ${dependientes} operación(es) que dependen de esta.` : ""),
            textoConfirmar: "Descartar",
            peligroso: true,
        });
        if (!ok) return;
        const descartadas = await descartarOperacion(operacion.id_local);
        notificar(`${descartadas.length} operación(es) descartada(s)`, "info");
    };

    return (
        <li className={`${styles.operacion} ${styles[operacion.estado] || ""}`}>
            <div className={styles.cabecera}>
                <div>
                    <strong>{TIPOS[operacion.tipo]?.descripcion || operacion.tipo}</strong>
                    <span className={styles.resumen}>{resumen(operacion)}</span>
                </div>
                <Etiqueta tipo={etiqueta.tipo} icono={etiqueta.icono}>{etiqueta.texto}</Etiqueta>
            </div>
            <p className={styles.meta}>
                Registrada el {formatoFechaHora(operacion.fecha_dispositivo)}
                {operacion.aplicada_en ? ` · sincronizada el ${formatoFechaHora(operacion.aplicada_en)}` : ""}
                {operacion.resuelta_con_existente ? " · se usó un registro existente" : ""}
            </p>
            {dependencias.length > 0 && operacion.estado !== ESTADOS.APLICADA && (
                <p className={styles.meta}>Depende de: {dependencias.map(resumen).join(", ")}</p>
            )}
            {operacion.error && operacion.estado !== ESTADOS.APLICADA && (
                <p className={operacion.estado === ESTADOS.CON_PROBLEMAS ? styles.error : styles.meta}>
                    {operacion.estado === ESTADOS.PENDIENTE ? "Último intento: " : ""}
                    {operacion.error.mensaje}
                </p>
            )}
            {operacion.estado === ESTADOS.CON_PROBLEMAS && operacion.error?.codigo === "CONFLICTO_EDICION" && (
                <DetalleConflicto operacion={operacion} />
            )}
            {operacion.estado === ESTADOS.CON_PROBLEMAS && (
                <AccionesProblema operacion={operacion} alDescartar={descartar} />
            )}
            {operacion.estado === ESTADOS.PENDIENTE && !operacion.bloqueada && (
                <div className={ui.grupoBotones}>
                    <button type="button" className={`${ui.boton} ${ui.peligro} ${ui.pequeno}`} onClick={descartar}>
                        Descartar
                    </button>
                </div>
            )}
        </li>
    );
}

/**
 * Operaciones hechas sin conexión (PLAN_OFFLINE.md, fase B2): pendientes, sincronizadas y con
 * problemas. Nada se descarta en silencio: lo rechazado queda aquí hasta que se corrija,
 * se reintente o se descarte con confirmación.
 */
export default function PaginaPendientes() {
    const { user } = useSesion();
    const { conectado } = useConexion();
    const { disponible, cargando, operaciones, deOtrosUsuarios, pendientes, conProblemas, aplicadas } =
        useOperacionesPendientes();

    if (!disponible) {
        return (
            <main className={styles.pagina}>
                <EstadoVacio
                    icono="bx bx-desktop"
                    titulo="Solo en la app instalada"
                    texto="Las operaciones sin conexión se guardan en la app de escritorio o de Android."
                />
            </main>
        );
    }
    if (cargando) return <Cargando />;

    const porId = new Map(operaciones.map((o) => [o.id_local, o]));
    const ordenadas = [...operaciones].sort((a, b) => {
        const peso = (o) => (o.estado === ESTADOS.CON_PROBLEMAS ? 0 : o.estado === ESTADOS.APLICADA ? 2 : 1);
        return peso(a) - peso(b) || b.creada - a.creada;
    });

    return (
        <main className={styles.pagina}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>Pendientes de sincronizar</h2>
                    <p>
                        Proveedores y compras registrados sin conexión. Se envían solos cuando vuelve la conexión,
                        en el orden en que se hicieron.
                    </p>
                </div>
                <div className={ui.grupoBotones}>
                    <button
                        type="button"
                        className={ui.boton}
                        disabled={!conectado || pendientes === 0}
                        onClick={() => programarEnvio(0)}
                    >
                        <i className="bx bx-refresh" /> Enviar ahora
                    </button>
                    <button
                        type="button"
                        className={ui.boton}
                        disabled={aplicadas === 0}
                        onClick={() => limpiarAplicadas(user?.id)}
                    >
                        <i className="bx bx-trash" /> Quitar sincronizadas
                    </button>
                </div>
            </header>

            <div className={styles.resumenes}>
                <div className={styles.cifra}><span>{pendientes}</span>pendientes</div>
                <div className={`${styles.cifra} ${conProblemas ? styles.cifraProblema : ""}`}><span>{conProblemas}</span>con problemas</div>
                <div className={styles.cifra}><span>{aplicadas}</span>sincronizadas</div>
            </div>

            {!conectado && pendientes > 0 && (
                <p className={ui.aviso}>Sin conexión: las operaciones se enviarán cuando vuelva.</p>
            )}
            {deOtrosUsuarios > 0 && (
                <p className={ui.ayuda}>
                    Hay {deOtrosUsuarios} operación(es) de otro usuario en este equipo. Se enviarán cuando ese usuario
                    inicie sesión.
                </p>
            )}

            {ordenadas.length === 0 ? (
                <EstadoVacio icono="bx bx-check-circle" titulo="Todo sincronizado" texto="No hay operaciones pendientes." />
            ) : (
                <ul className={styles.lista}>
                    {ordenadas.map((operacion) => (
                        <TarjetaOperacion key={operacion.id_local} operacion={operacion} porId={porId} />
                    ))}
                </ul>
            )}
        </main>
    );
}
