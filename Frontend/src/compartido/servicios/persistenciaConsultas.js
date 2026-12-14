import { persistQueryClientRestore, persistQueryClientSave } from "@tanstack/react-query-persist-client";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerUrlBackend } from "@/compartido/servicios/urlBase";
import { esTauri } from "@/compartido/utilidades/plataforma";
import { fechaNegocioISO, hoyNegocioISO } from "@/compartido/utilidades/fechas";
import { obtenerVentas } from "@/modulos/ventas/servicios/ventas.servicio";

/**
 * Persistencia local de la caché de React Query (PLAN_OFFLINE.md, fase A2).
 *
 * Solo en la app instalada (Tauri: Windows, Linux, Android). La web no guarda nada.
 *
 * - Se guarda en IndexedDB del WebView (base «cigarreria-cache»), que sobrevive al cierre de la
 *   app y al reinicio del equipo. La cola de operaciones pendientes (bloque B) irá en otra base:
 *   esta caché se borra al cerrar sesión; la cola no.
 * - Solo se guardan las consultas de la lista blanca (RAICES_GUARDADAS) que tengan datos recibidos
 *   del servidor hace menos de MAX_EDAD_MS (aunque su último intento haya fallado). No se guardan libro mayor, finanzas, usuarios, estadísticas ni mesas.
 * - La llave de invalidación (versión de la app + servidor + usuario + rol) descarta la caché de
 *   otra versión, otro servidor u otro usuario.
 * - Lo guardado nunca se envía al servidor: solo se muestra hasta que llega la respuesta nueva.
 */

/** Días que se conserva la información guardada sin volver a confirmarla con el servidor. */
export const MAX_EDAD_MS = 1000 * 60 * 60 * 24 * 7;

/**
 * gcTime de las consultas que se guardan. En la app instalada debe cubrir MAX_EDAD_MS: si React
 * Query borra de memoria una consulta sin pantalla abierta, también desaparecería de lo guardado.
 * En la web se mantienen los 10 minutos de siempre.
 */
export const GC_CONSULTAS_GUARDADAS = esTauri() ? MAX_EDAD_MS : 1000 * 60 * 10;

/** gcTime por defecto del QueryClient (undefined = el de React Query, como antes, en la web). */
export const GC_POR_DEFECTO = esTauri() ? MAX_EDAD_MS : undefined;

const NOMBRE_BASE = "cigarreria-cache";
const ALMACEN = "consultas";
const CLAVE = "react-query";
const ESPERA_GUARDADO_MS = 1000;

/** Primer elemento de las llaves que se guardan (ver llavesConsulta.js). */
const RAICES_GUARDADAS = new Set([
    // Productos, catálogo, presentaciones, categorías y marcas
    llaves.catalogo.todos[0],
    llaves.productos.todos[0],
    llaves.categorias.todas[0],
    llaves.marcas.todas[0],
    // Inventario, existencias, almacenes y movimientos (incluye el consumo propio)
    llaves.inventario.todo[0],
    llaves.almacenes.todos[0],
    llaves.movimientosInventario.todos[0],
    // Ventas y su detalle (recibos)
    llaves.ventas.todas[0],
    // Deudas: solo consulta
    llaves.deudas.lista[0],
    llaves.deudas.usuario(0)[0],
    llaves.deudas.detalle(0)[0],
    // Compras y sus detalles (sin pagos, cajas, bolsillos ni libro mayor)
    llaves.compras.todas[0],
    llaves.compras.detalle(0)[0],
    llaves.compras.productos[0],
    llaves.compras.historialPrecios({})[0],
    llaves.compras.alertas(0)[0],
    // Proveedores
    llaves.proveedores.todos[0],
    llaves.proveedores.detalle(0)[0],
    llaves.proveedores.yo[0],
    llaves.proveedores.productos(0)[0],
    llaves.proveedores.compras(0)[0],
    llaves.proveedores.historialPrecios(0)[0],
    // Métodos de pago (recibos) y perfil propio
    llaves.pos.metodosPago[0],
    llaves.perfil.todos[0],
]);

// ============================================================
// INDEXEDDB
// ============================================================

let promesaBase = null;

function abrirBase() {
    if (!promesaBase) {
        promesaBase = new Promise((resolver, rechazar) => {
            const solicitud = indexedDB.open(NOMBRE_BASE, 1);
            solicitud.onupgradeneeded = () => solicitud.result.createObjectStore(ALMACEN);
            solicitud.onsuccess = () => resolver(solicitud.result);
            solicitud.onerror = () => rechazar(solicitud.error);
        }).catch((error) => {
            promesaBase = null;
            throw error;
        });
    }
    return promesaBase;
}

async function operacion(modo, accion) {
    const base = await abrirBase();
    return new Promise((resolver, rechazar) => {
        const transaccion = base.transaction(ALMACEN, modo);
        const solicitud = accion(transaccion.objectStore(ALMACEN));
        transaccion.oncomplete = () => resolver(solicitud.result);
        transaccion.onerror = () => rechazar(transaccion.error);
        transaccion.onabort = () => rechazar(transaccion.error);
    });
}

/**
 * Una consulta con datos cuyo último intento falló (p. ej. sin conexión) se guarda como su última
 * respuesta correcta: sin el error y con su fecha original. Al restaurarla, React Query la trata
 * como dato antiguo que hay que actualizar, en lugar de mostrar el error en pantalla.
 */
function sinErroresDeActualizacion(cliente) {
    const queries = cliente.clientState.queries.map((consulta) => {
        if (consulta.state.status !== "error") return consulta;
        return {
            ...consulta,
            state: {
                ...consulta.state,
                status: "success",
                error: null,
                errorUpdatedAt: 0,
                fetchFailureCount: 0,
                fetchFailureReason: null,
                fetchStatus: "idle",
            },
        };
    });
    return { ...cliente, clientState: { ...cliente.clientState, queries } };
}

const persistidor = {
    persistClient: (cliente) =>
        operacion("readwrite", (almacen) => almacen.put(sinErroresDeActualizacion(cliente), CLAVE)),
    restoreClient: () => operacion("readonly", (almacen) => almacen.get(CLAVE)),
    removeClient: () => operacion("readwrite", (almacen) => almacen.delete(CLAVE)),
};

// ============================================================
// RESTAURAR, GUARDAR Y BORRAR
// ============================================================

/** Llave de invalidación: cambia con la versión, el servidor, el usuario o el rol. */
export function construirLlaveCache(idUsuario, rol) {
    return [import.meta.env.VITE_VERSION_APP || "", obtenerUrlBackend(), idUsuario, rol].join("|");
}

function debeGuardarse(consulta) {
    const { data, dataUpdatedAt } = consulta.state;
    return (
        // Se guarda toda consulta con datos, también si su último intento falló (p. ej. sin
        // conexión): exigir status "success" haría desaparecer lo guardado al perder la red.
        // La edad se mide desde la última respuesta correcta (dataUpdatedAt), no desde el error.
        data !== undefined &&
        dataUpdatedAt > 0 &&
        RAICES_GUARDADAS.has(consulta.queryKey[0]) &&
        consulta.meta?.guardarLocal !== false &&
        // Lo que lleva más de MAX_EDAD_MS sin confirmarse con el servidor deja de guardarse.
        Date.now() - dataUpdatedAt < MAX_EDAD_MS
    );
}

/** Carga en memoria lo guardado. Si no coincide la llave o está vencido, lo borra. Nunca lanza. */
export async function restaurarCache(queryClient, llaveCache) {
    try {
        await persistQueryClientRestore({
            queryClient,
            persister: persistidor,
            buster: llaveCache,
            maxAge: MAX_EDAD_MS,
        });
    } catch (error) {
        // persistQueryClientRestore ya descartó la copia dañada.
        console.warn("No se pudo recuperar la información guardada:", error);
    }
}

/**
 * Guarda la caché cuando cambia, como máximo una vez por ESPERA_GUARDADO_MS, y también al pasar
 * la app a segundo plano (Android puede cerrarla sin aviso). Devuelve la función para detenerlo:
 * al detenerse se descarta cualquier guardado pendiente.
 */
export function suscribirGuardado(queryClient, llaveCache) {
    let temporizador = null;
    let activo = true;

    const guardar = () => {
        clearTimeout(temporizador);
        temporizador = null;
        if (!activo) return;
        persistQueryClientSave({
            queryClient,
            persister: persistidor,
            buster: llaveCache,
            dehydrateOptions: { shouldDehydrateQuery: debeGuardarse },
        }).catch((error) => console.warn("No se pudo guardar la información local:", error));
    };

    const programar = () => {
        if (activo && !temporizador) temporizador = setTimeout(guardar, ESPERA_GUARDADO_MS);
    };

    const alOcultar = () => {
        if (document.visibilityState === "hidden" && temporizador) guardar();
    };

    const cancelarCache = queryClient.getQueryCache().subscribe((evento) => {
        if (["added", "removed", "updated"].includes(evento.type)) programar();
    });
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", alOcultar);

    return () => {
        activo = false;
        clearTimeout(temporizador);
        temporizador = null;
        cancelarCache();
        document.removeEventListener("visibilitychange", alOcultar);
        window.removeEventListener("pagehide", alOcultar);
    };
}

/** Borra la información guardada en el dispositivo (cierre de sesión o sesión expirada). */
export async function borrarCacheGuardada() {
    try {
        await persistidor.removeClient();
    } catch (error) {
        console.warn("No se pudo borrar la información local:", error);
    }
}

// ============================================================
// PRECARGA DE RECIBOS
// ============================================================

const DIAS_RECIBOS = 7;
const PAGINAS_MAXIMAS = 5;
const LIMITE_PAGINA = 200;
const PRECARGA_CADA_MS = 1000 * 60 * 10;
const CLAVE_ULTIMA_PRECARGA = "ultima_precarga_recibos";

/**
 * Descarga el detalle de las ventas de los últimos DIAS_RECIBOS días (hasta
 * PAGINAS_MAXIMAS × LIMITE_PAGINA) y lo deja en la caché de cada venta, para consultar y
 * reimprimir sus recibos sin conexión. Solo personal; como mucho cada PRECARGA_CADA_MS.
 * Nunca lanza: sin conexión simplemente no hace nada.
 */
export async function precargarRecibos(queryClient, { idUsuario, rol }) {
    if (![1, 2].includes(rol)) return;
    const marca = `${CLAVE_ULTIMA_PRECARGA}:${idUsuario}`;
    const ultima = Number(sessionStorage.getItem(marca) || 0);
    if (Date.now() - ultima < PRECARGA_CADA_MS) return;

    const filtros = {
        desde: fechaNegocioISO(new Date(Date.now() - (DIAS_RECIBOS - 1) * 24 * 60 * 60 * 1000)),
        hasta: hoyNegocioISO(),
        limite: LIMITE_PAGINA,
        incluir_detalle: true,
    };
    try {
        for (let pagina = 1; pagina <= PAGINAS_MAXIMAS; pagina += 1) {
            const respuesta = await obtenerVentas({ ...filtros, pagina });
            const items = respuesta?.items || [];
            items.forEach((item) => {
                if (item.detalle) queryClient.setQueryData(llaves.ventas.detalle(item.id_venta), item.detalle);
            });
            if (pagina * LIMITE_PAGINA >= (respuesta?.total || 0)) break;
        }
        sessionStorage.setItem(marca, String(Date.now()));
    } catch {
        // Sin conexión o error del servidor: se intentará en el próximo inicio.
    }
}
