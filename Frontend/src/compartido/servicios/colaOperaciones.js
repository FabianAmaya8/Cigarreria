import { solicitarJson } from "@/compartido/servicios/clienteApi";
import { estaConectado, suscribirConexion } from "@/compartido/servicios/estadoConexion";
import { obtenerIdDispositivo } from "@/compartido/servicios/dispositivo";
import { obtenerUrlBackend } from "@/compartido/servicios/urlBase";
import { esTauri } from "@/compartido/utilidades/plataforma";

/**
 * Cola de operaciones hechas sin conexión (PLAN_OFFLINE.md, sección 2.3 y fase B2). Solo Tauri (D7).
 *
 * Cada operación se guarda en IndexedDB («cigarreria-operaciones»), aparte de la caché de consultas:
 * sobrevive al cierre de la app, al cierre de sesión y a la expiración del token (D2), y queda
 * ligada al usuario que la creó y al servidor en que lo hizo: solo se envía cuando ese mismo usuario
 * tiene la sesión iniciada en ese mismo servidor (los ids de otro servidor no sirven).
 *
 * Registro:
 *   { id_local, clave_operacion, tipo, datos, objetivo?, valores_anteriores?, depende_de: [id_local],
 *     id_usuario, servidor, id_dispositivo, fecha_dispositivo, creada, estado, intentos, siguiente_intento,
 *     resultado, error }
 *   estado: pendiente | enviando | aplicada | con_problemas
 *
 * Ids temporales: una operación puede usar el resultado de otra anterior con el texto
 * `local:<id_local>` (p. ej. la compra de un proveedor creado sin conexión). Al enviarla se
 * reemplaza por el id real, y la dependencia se deduce sola.
 *
 * Envío: de una en una, en orden de creación, respetando dependencias. Error de red o del
 * servidor (5xx) → se reintenta con espera creciente; rechazo (4xx, 409) → «con problemas» hasta que
 * el usuario la corrija, la reintente o la descarte (lo que dependa de ella queda bloqueado).
 * Varias ventanas: el envío usa un cerrojo (Web Locks) y los cambios se avisan entre ventanas
 * (BroadcastChannel). Duplicados: las creaciones llevan `clave_operacion` (el backend devuelve lo ya
 * creado) y las ediciones `valores_anteriores` (si ya se aplicaron, se reconoce y no se repiten).
 *
 * Ninguna operación de la cola mueve stock ni dinero (sección 2.4).
 */

const BASE = "cigarreria-operaciones";
const ALMACEN = "operaciones";
const CANAL = "cigarreria-operaciones";
const CERROJO = "cigarreria-cola-operaciones";

const ESPERAS_MS = [5000, 15000, 30000, 60000, 120000, 300000];
/** Un envío sin respuesta en este tiempo se trata como corte (p. ej. VPN sin red debajo). */
const TIEMPO_LIMITE_ENVIO_MS = 20000;
/** Las sincronizadas se quitan solas de la lista pasado este tiempo. */
const CONSERVAR_APLICADAS_MS = 7 * 24 * 60 * 60 * 1000;
const PREFIJO_LOCAL = "local:";

export const ESTADOS = Object.freeze({
    PENDIENTE: "pendiente",
    ENVIANDO: "enviando",
    APLICADA: "aplicada",
    CON_PROBLEMAS: "con_problemas",
});

/**
 * Tipos permitidos en esta etapa (sección 3) y cómo se envían.
 * - ruta(objetivo): endpoint; `objetivo` es el id del registro editado (puede ser `local:…`).
 * - creacion: lleva clave_operacion y fecha_registro_dispositivo.
 * - campos: campos de la edición que se comparan para reconocer si ya se aplicó.
 */
export const TIPOS = Object.freeze({
    crear_proveedor: {
        descripcion: "Crear proveedor",
        metodo: "POST",
        ruta: () => "/api/proveedores/",
        creacion: true,
        idResultado: (r) => r?.id_proveedor,
    },
    editar_proveedor: {
        descripcion: "Editar proveedor",
        metodo: "PUT",
        ruta: (objetivo) => `/api/proveedores/${objetivo}`,
        idResultado: (r) => r?.id_proveedor,
    },
    crear_compra: {
        descripcion: "Crear compra",
        metodo: "POST",
        ruta: () => "/api/compras/",
        creacion: true,
        idResultado: (r) => r?.id_compra,
    },
    editar_compra: {
        descripcion: "Editar compra",
        metodo: "PUT",
        ruta: (objetivo) => `/api/compras/${objetivo}`,
        idResultado: (r) => r?.id_compra,
    },
});

// ============================================================
// INDEXEDDB
// ============================================================

let basePromesa = null;

function abrirBase() {
    if (basePromesa) return basePromesa;
    basePromesa = new Promise((resolver, rechazar) => {
        const solicitud = indexedDB.open(BASE, 1);
        solicitud.onupgradeneeded = () => {
            const almacen = solicitud.result.createObjectStore(ALMACEN, { keyPath: "id_local" });
            almacen.createIndex("id_usuario", "id_usuario");
        };
        solicitud.onsuccess = () => resolver(solicitud.result);
        solicitud.onerror = () => {
            basePromesa = null;
            rechazar(solicitud.error);
        };
    });
    return basePromesa;
}

async function transaccion(modo, accion) {
    const base = await abrirBase();
    return new Promise((resolver, rechazar) => {
        const tx = base.transaction(ALMACEN, modo);
        const almacen = tx.objectStore(ALMACEN);
        let resultado;
        Promise.resolve(accion(almacen)).then((r) => {
            resultado = r;
        });
        tx.oncomplete = () => resolver(resultado);
        tx.onerror = () => rechazar(tx.error);
        tx.onabort = () => rechazar(tx.error);
    });
}

const pedir = (solicitud) =>
    new Promise((resolver, rechazar) => {
        solicitud.onsuccess = () => resolver(solicitud.result);
        solicitud.onerror = () => rechazar(solicitud.error);
    });

async function leerTodas() {
    const base = await abrirBase();
    const tx = base.transaction(ALMACEN, "readonly");
    const todas = await pedir(tx.objectStore(ALMACEN).getAll());
    return todas.sort((a, b) => a.creada - b.creada || (a.id_local < b.id_local ? -1 : 1));
}

async function guardar(operacion) {
    await transaccion("readwrite", (almacen) => almacen.put(operacion));
    avisarCambio();
    return operacion;
}

/** Modifica una operación leyéndola dentro de la misma transacción (sin pisar cambios de otra ventana). */
async function modificar(idLocal, cambio) {
    let resultado = null;
    await transaccion("readwrite", async (almacen) => {
        const actual = await pedir(almacen.get(idLocal));
        if (!actual) return;
        resultado = { ...actual, ...cambio(actual) };
        almacen.put(resultado);
    });
    if (resultado) avisarCambio();
    return resultado;
}

// ============================================================
// AVISOS DE CAMBIO (esta ventana y las demás)
// ============================================================

const suscriptores = new Set();
let canal = null;

function obtenerCanal() {
    if (canal || typeof BroadcastChannel === "undefined") return canal;
    canal = new BroadcastChannel(CANAL);
    canal.onmessage = () => suscriptores.forEach((alCambiar) => alCambiar());
    return canal;
}

function avisarCambio() {
    suscriptores.forEach((alCambiar) => alCambiar());
    try {
        obtenerCanal()?.postMessage("cambio");
    } catch {
        // Sin canal: las demás ventanas se enteran al volver a leer.
    }
}

/** Se llama cuando cambia la cola (aquí o en otra ventana). Devuelve la función para dejar de escuchar. */
export function suscribirCola(alCambiar) {
    obtenerCanal();
    suscriptores.add(alCambiar);
    return () => suscriptores.delete(alCambiar);
}

// ============================================================
// IDS TEMPORALES Y DEPENDENCIAS
// ============================================================

export const esIdLocal = (valor) => typeof valor === "string" && valor.startsWith(PREFIJO_LOCAL);
export const idLocalDe = (idLocal) => `${PREFIJO_LOCAL}${idLocal}`;

function idsLocalesUsados(valor, encontrados = new Set()) {
    if (esIdLocal(valor)) encontrados.add(valor.slice(PREFIJO_LOCAL.length));
    else if (Array.isArray(valor)) valor.forEach((v) => idsLocalesUsados(v, encontrados));
    else if (valor && typeof valor === "object") Object.values(valor).forEach((v) => idsLocalesUsados(v, encontrados));
    return encontrados;
}

function reemplazarIdsLocales(valor, ids) {
    if (esIdLocal(valor)) {
        const real = ids.get(valor.slice(PREFIJO_LOCAL.length));
        if (real === undefined) throw new Error(`Falta el resultado de la operación ${valor}`);
        return real;
    }
    if (Array.isArray(valor)) return valor.map((v) => reemplazarIdsLocales(v, ids));
    if (valor && typeof valor === "object") {
        return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, reemplazarIdsLocales(v, ids)]));
    }
    return valor;
}

// ============================================================
// API PÚBLICA
// ============================================================

/** La operación es del usuario indicado en el servidor configurado ahora. */
export function esDelUsuario(operacion, idUsuario) {
    return operacion.id_usuario === idUsuario && (operacion.servidor ?? obtenerUrlBackend()) === obtenerUrlBackend();
}

/** ¿El valor (datos, objetivo…) usa el resultado de alguna operación aún no sincronizada? */
export const contieneIdLocal = (...valores) => idsLocalesUsados(valores).size > 0;

/**
 * ¿Esta escritura va a la cola? Sí, en la app instalada, si no hay conexión o si depende de algo
 * creado sin conexión que aún no llega al servidor (su id real todavía no existe). Con conexión y sin
 * dependencias se envía como siempre (sección 2.3: la cola es solo para lo hecho sin conexión).
 */
export function debeUsarCola(...valores) {
    return colaDisponible() && (!estaConectado() || contieneIdLocal(...valores));
}

/**
 * Cambia una creación aún no sincronizada (p. ej. editar un proveedor creado sin conexión). Si ya se
 * está enviando o ya se aplicó, se agrega una edición que se aplicará después sobre el registro real.
 */
export async function editarCreacionPendiente(idLocal, cambios, idUsuario, descripcion) {
    const actual = (await leerTodas()).find((o) => o.id_local === idLocal);
    if (!actual) throw new Error("La operación ya no existe: revisa la lista de pendientes.");
    if (actual.estado === ESTADOS.PENDIENTE || actual.estado === ESTADOS.CON_PROBLEMAS) {
        await corregirOperacion(idLocal, { datos: { ...actual.datos, ...cambios } });
        return actual;
    }
    const tipo = actual.tipo === "crear_proveedor" ? "editar_proveedor" : "editar_compra";
    const base = actual.estado === ESTADOS.APLICADA ? actual.resultado || {} : actual.datos || {};
    const anteriores = Object.fromEntries(Object.keys(cambios).map((campo) => [
        campo,
        // La compra serializada trae el proveedor como objeto.
        base[campo] ?? (campo === "id_proveedor" ? base.proveedor?.id_proveedor : null) ?? null,
    ]));
    return encolarOperacion({
        tipo,
        datos: cambios,
        objetivo: idLocalDe(idLocal),
        valores_anteriores: anteriores,
        id_usuario: idUsuario,
        descripcion,
    });
}

/** La cola solo existe en la app instalada (D7). */
export function colaDisponible() {
    return esTauri() && typeof indexedDB !== "undefined";
}

function nuevoUuid() {
    return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Agrega una operación a la cola y empieza a enviarla si hay conexión.
 * @param {{ tipo: keyof TIPOS, datos: object, objetivo?: number|string, valores_anteriores?: object,
 *           id_usuario: number, depende_de?: string[], descripcion?: string }} operacion
 *        descripcion: texto para la lista de pendientes (p. ej. «Compra a Distribuidora X, 5 productos»).
 * @returns {Promise<object>} la operación guardada (su `id_local` sirve como `local:<id_local>`).
 */
export async function encolarOperacion({ tipo, datos, objetivo, valores_anteriores, id_usuario, depende_de = [], descripcion = null }) {
    if (!colaDisponible()) throw new Error("Las operaciones sin conexión solo están disponibles en la app instalada.");
    if (!TIPOS[tipo]) throw new Error(`Tipo de operación no permitido sin conexión: ${tipo}`);
    if (id_usuario === undefined || id_usuario === null) throw new Error("La operación debe tener usuario.");
    if (TIPOS[tipo].creacion === undefined && (objetivo === undefined || objetivo === null)) {
        throw new Error("Una edición debe indicar el registro que modifica.");
    }

    const idLocal = nuevoUuid();
    const dependencias = new Set(depende_de);
    idsLocalesUsados({ datos, objetivo }).forEach((id) => dependencias.add(id));

    const operacion = {
        id_local: idLocal,
        clave_operacion: TIPOS[tipo].creacion ? nuevoUuid() : null,
        tipo,
        descripcion,
        datos,
        objetivo: objetivo ?? null,
        valores_anteriores: valores_anteriores ?? null,
        depende_de: [...dependencias],
        id_usuario,
        servidor: obtenerUrlBackend(),
        id_dispositivo: obtenerIdDispositivo(),
        fecha_dispositivo: new Date().toISOString(),
        creada: Date.now(),
        estado: ESTADOS.PENDIENTE,
        intentos: 0,
        siguiente_intento: 0,
        resultado: null,
        error: null,
    };
    await guardar(operacion);
    programarEnvio(0);
    return operacion;
}

/** Todas las operaciones (de todos los usuarios), en orden de creación. */
export async function listarOperaciones() {
    if (!colaDisponible()) return [];
    try {
        return await leerTodas();
    } catch {
        return [];
    }
}

/** Operaciones sin aplicar de un usuario (para avisar antes de cerrar sesión). */
export async function contarPendientes(idUsuario) {
    const todas = await listarOperaciones();
    return todas.filter((o) => esDelUsuario(o, idUsuario) && o.estado !== ESTADOS.APLICADA).length;
}

/** Vuelve a intentar una operación con problemas (o pendiente en espera) ahora. */
export async function reintentarOperacion(idLocal) {
    await modificar(idLocal, (o) =>
        o.estado === ESTADOS.APLICADA ? {} : { estado: ESTADOS.PENDIENTE, siguiente_intento: 0, error: null },
    );
    programarEnvio(0);
}

/** Corrige los datos (o los valores anteriores) de una operación y la vuelve a poner pendiente. */
export async function corregirOperacion(idLocal, { datos, valores_anteriores } = {}) {
    await modificar(idLocal, (o) => {
        if (o.estado === ESTADOS.APLICADA || o.estado === ESTADOS.ENVIANDO) return {};
        return {
            datos: datos ?? o.datos,
            valores_anteriores: valores_anteriores === undefined ? o.valores_anteriores : valores_anteriores,
            estado: ESTADOS.PENDIENTE,
            siguiente_intento: 0,
            error: null,
        };
    });
    programarEnvio(0);
}

/**
 * Da por resuelta una operación con un registro que ya existe en el servidor (p. ej. «usar el
 * proveedor existente» ante un duplicado). Lo que dependa de ella usará ese id.
 */
export async function resolverConExistente(idLocal, resultado) {
    await modificar(idLocal, (o) =>
        o.estado === ESTADOS.APLICADA ? {} : { estado: ESTADOS.APLICADA, resultado, error: null, resuelta_con_existente: true },
    );
    programarEnvio(0);
}

/**
 * Descarta una operación sin aplicar. Las que dependen de ella se descartan también (no podrían
 * enviarse nunca). Devuelve los id_local descartados.
 */
export async function descartarOperacion(idLocal) {
    const todas = await leerTodas();
    const descartar = new Set([idLocal]);
    let crecio = true;
    while (crecio) {
        crecio = false;
        for (const o of todas) {
            if (!descartar.has(o.id_local) && o.depende_de.some((d) => descartar.has(d))) {
                descartar.add(o.id_local);
                crecio = true;
            }
        }
    }
    const aBorrar = todas.filter((o) => descartar.has(o.id_local) && o.estado !== ESTADOS.APLICADA && o.estado !== ESTADOS.ENVIANDO);
    await transaccion("readwrite", (almacen) => aBorrar.forEach((o) => almacen.delete(o.id_local)));
    avisarCambio();
    return aBorrar.map((o) => o.id_local);
}

/**
 * Quita de la lista las operaciones ya aplicadas de un usuario (salvo las que otra pendiente necesita).
 * Con `anterioresA` (marca de tiempo) solo las aplicadas antes de ese momento.
 */
export async function limpiarAplicadas(idUsuario, { anterioresA = Infinity } = {}) {
    const todas = await leerTodas();
    const necesarias = new Set(
        todas.filter((o) => o.estado !== ESTADOS.APLICADA).flatMap((o) => o.depende_de),
    );
    const aBorrar = todas.filter(
        (o) =>
            esDelUsuario(o, idUsuario) &&
            o.estado === ESTADOS.APLICADA &&
            (o.aplicada_en ?? 0) < anterioresA &&
            !necesarias.has(o.id_local),
    );
    if (!aBorrar.length) return 0;
    await transaccion("readwrite", (almacen) => aBorrar.forEach((o) => almacen.delete(o.id_local)));
    avisarCambio();
    return aBorrar.length;
}

// ============================================================
// ENVÍO
// ============================================================

let usuarioActivo = null;
let alAplicar = null;
let temporizador = null;
let alProblema = null;
let enviando = false;
let repetir = false;

/**
 * Activa el envío para el usuario con sesión (D2: solo sus operaciones). `null` lo detiene.
 * `alAplicarOperacion(operacion)` se llama tras aplicar cada una (para actualizar las consultas) y
 * `alProblemaOperacion(operacion)` cuando una queda «con problemas» (para avisar al usuario).
 */
export function activarEnvio(idUsuario, { alAplicarOperacion, alProblemaOperacion } = {}) {
    usuarioActivo = idUsuario ?? null;
    alAplicar = alAplicarOperacion || null;
    alProblema = alProblemaOperacion || null;
    if (usuarioActivo === null) {
        clearTimeout(temporizador);
        return;
    }
    limpiarAplicadas(usuarioActivo, { anterioresA: Date.now() - CONSERVAR_APLICADAS_MS }).catch(() => {});
    programarEnvio(0);
}

export function programarEnvio(espera = 0) {
    if (!colaDisponible() || usuarioActivo === null) return;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => {
        procesarCola().catch(() => {});
    }, espera);
}

/** Envía lo que se pueda. Con varias ventanas, solo una envía a la vez (Web Locks). */
export async function procesarCola() {
    if (!colaDisponible() || usuarioActivo === null) return;
    if (enviando) {
        repetir = true;
        return;
    }
    enviando = true;
    try {
        do {
            repetir = false;
            if (typeof navigator !== "undefined" && navigator.locks?.request) {
                await navigator.locks.request(CERROJO, { ifAvailable: true }, async (cerrojo) => {
                    if (cerrojo) await enviarPendientes();
                    // Otra ventana está enviando: se vuelve a mirar en un momento por si
                    // quedó algo nuevo que ella ya no alcance a ver.
                    else programarEnvio(2000);
                });
            } else {
                await enviarPendientes();
            }
        } while (repetir);
    } finally {
        enviando = false;
    }
}

function esperaDe(intentos) {
    return ESPERAS_MS[Math.min(intentos, ESPERAS_MS.length - 1)];
}

/** Una edición ya aplicada (envío repetido tras un corte): los valores actuales son los pedidos. */
function edicionYaAplicada(operacion, error) {
    const actuales = error?.detalle?.actuales;
    if (error?.codigo !== "CONFLICTO_EDICION" || !actuales) return false;
    return Object.entries(operacion.datos || {}).every(
        ([campo, valor]) => campo in actuales && valoresIguales(actuales[campo], valor),
    );
}

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/** Igualdad tolerante al formato (como core/conflictos.py): vacíos, números y fechas. */
function valoresIguales(a, b) {
    const vacio = (v) => v === null || v === undefined || v === "";
    if (vacio(a) || vacio(b)) return vacio(a) && vacio(b);
    if (typeof a === "boolean" || typeof b === "boolean") return String(a) === String(b);
    const textoA = String(a).trim();
    const textoB = String(b).trim();
    if (textoA === textoB) return true;
    if (PATRON_FECHA.test(textoA) && PATRON_FECHA.test(textoB)) {
        // Sin zona se leen igual en los dos lados; con fecha sola, se completa a medianoche.
        const fecha = (t) => Date.parse(t.length === 10 ? `${t}T00:00:00` : t.replace(" ", "T"));
        return fecha(textoA) === fecha(textoB);
    }
    const numeroA = Number(textoA);
    const numeroB = Number(textoB);
    return Number.isFinite(numeroA) && Number.isFinite(numeroB) && numeroA === numeroB;
}

async function enviarPendientes() {
    const usuario = usuarioActivo;
    let proxima = null;

    // Con el cerrojo nadie más está enviando: lo que quedó «enviando» es de un envío cortado
    // (cierre de la app, caída). Se vuelve a intentar sin riesgo de duplicar: las creaciones
    // llevan clave_operacion y las ediciones se reconocen si ya se aplicaron.
    for (const o of await leerTodas()) {
        if (o.estado === ESTADOS.ENVIANDO && esDelUsuario(o, usuario)) {
            await modificar(o.id_local, () => ({ estado: ESTADOS.PENDIENTE }));
        }
    }

    for (;;) {
        if (usuarioActivo !== usuario || !estaConectado()) return;

        const todas = await leerTodas();
        const porId = new Map(todas.map((o) => [o.id_local, o]));
        const ahora = Date.now();
        const ids = new Map(
            todas
                .filter((o) => o.estado === ESTADOS.APLICADA)
                .map((o) => [o.id_local, TIPOS[o.tipo]?.idResultado(o.resultado)]),
        );

        // Siguiente operación lista: de este usuario, pendiente, sin espera y con dependencias aplicadas.
        let siguiente = null;
        proxima = null;
        for (const o of todas) {
            if (!esDelUsuario(o, usuario) || o.estado !== ESTADOS.PENDIENTE) continue;
            const dependencias = o.depende_de.map((d) => porId.get(d));
            if (dependencias.some((d) => !d || d.estado !== ESTADOS.APLICADA)) continue;
            if (o.siguiente_intento > ahora) {
                proxima = proxima === null ? o.siguiente_intento : Math.min(proxima, o.siguiente_intento);
                continue;
            }
            siguiente = o;
            break;
        }
        if (!siguiente) break;

        const tipo = TIPOS[siguiente.tipo];
        let cuerpo;
        let ruta;
        try {
            cuerpo = reemplazarIdsLocales(siguiente.datos || {}, ids);
            ruta = tipo.ruta(reemplazarIdsLocales(siguiente.objetivo, ids));
        } catch (error) {
            await modificar(siguiente.id_local, () => ({
                estado: ESTADOS.CON_PROBLEMAS,
                error: { mensaje: error.message, estado: 0, codigo: "DEPENDENCIA", detalle: null },
            }));
            continue;
        }
        if (tipo.creacion) {
            cuerpo = { ...cuerpo, clave_operacion: siguiente.clave_operacion, fecha_registro_dispositivo: siguiente.fecha_dispositivo };
        }
        if (siguiente.valores_anteriores) {
            cuerpo = { ...cuerpo, valores_anteriores: reemplazarIdsLocales(siguiente.valores_anteriores, ids) };
        }

        await modificar(siguiente.id_local, (o) => ({ estado: ESTADOS.ENVIANDO, intentos: o.intentos + 1 }));

        try {
            const resultado = await solicitarJson(ruta, {
                metodo: tipo.metodo,
                cuerpo,
                tiempoLimite: TIEMPO_LIMITE_ENVIO_MS,
                mensajeError: `No se pudo aplicar: ${tipo.descripcion.toLowerCase()}`,
            });
            const aplicada = await modificar(siguiente.id_local, () => ({
                estado: ESTADOS.APLICADA,
                resultado,
                error: null,
                aplicada_en: Date.now(),
            }));
            try {
                alAplicar?.(aplicada);
            } catch {
                // El aviso a las pantallas nunca detiene la cola.
            }
        } catch (error) {
            const datosError = {
                mensaje: error?.message || "Error desconocido",
                estado: error?.estado ?? 0,
                codigo: error?.codigo ?? null,
                detalle: error?.detalle ?? null,
            };
            if (edicionYaAplicada(siguiente, error)) {
                const aplicada = await modificar(siguiente.id_local, () => ({
                    estado: ESTADOS.APLICADA,
                    resultado: { ...(error.detalle.actuales || {}), ...idEditado(siguiente, ids) },
                    error: null,
                    aplicada_en: Date.now(),
                }));
                alAplicar?.(aplicada);
                continue;
            }
            const transitorio = datosError.estado === 0 || datosError.estado >= 500 || datosError.estado === 401 || datosError.estado === 429;
            if (transitorio) {
                await modificar(siguiente.id_local, (o) => ({
                    estado: ESTADOS.PENDIENTE,
                    siguiente_intento: Date.now() + esperaDe(o.intentos - 1),
                    error: datosError,
                }));
                // Sin conexión o sesión vencida: se para hasta que algo cambie.
                if (datosError.estado === 0 || datosError.estado === 401) return;
                continue;
            }
            const conProblemas = await modificar(siguiente.id_local, () => ({ estado: ESTADOS.CON_PROBLEMAS, error: datosError }));
            try {
                alProblema?.(conProblemas);
            } catch {
                // Igual que alAplicar.
            }
        }
    }

    if (proxima !== null) programarEnvio(Math.max(1000, proxima - Date.now()));
}

function idEditado(operacion, ids) {
    const id = reemplazarIdsLocales(operacion.objetivo, ids);
    return operacion.tipo === "editar_proveedor" ? { id_proveedor: id } : { id_compra: id };
}

// Al volver la conexión se intenta enviar al momento.
if (typeof window !== "undefined") {
    suscribirConexion(() => {
        if (estaConectado()) programarEnvio(0);
    });
}
