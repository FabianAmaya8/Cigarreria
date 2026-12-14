import {
    ESTADOS,
    editarCreacionPendiente,
    encolarOperacion,
    esIdLocal,
    idLocalDe,
} from "@/compartido/servicios/colaOperaciones";
import { diaCalendarioISO } from "@/compartido/utilidades/fechas";

/**
 * Compras sin conexión (PLAN_OFFLINE.md, fase B3).
 * - Crear compra y editar su cabecera (incluida la cancelación) van a la cola. La fecha del pedido la
 *   pone el servidor al recibirla (D3). Recepción, pagos y devoluciones siguen solo en línea.
 * - Las listas muestran lo pendiente encima de lo del servidor, con `_pendiente`.
 * - Borrador local del formulario de nueva compra (por usuario), para no perderlo al cerrar.
 */

export const CAMPOS_CABECERA = ["id_proveedor", "numero_factura", "fecha_entrega", "observaciones", "estado_pedido"];

const sinAplicar = (o) => o.estado !== ESTADOS.APLICADA;
const vacioANulo = (v) => (v === "" || v === undefined ? null : v);
const idProveedorDe = (compra) => compra?.proveedor?.id_proveedor ?? compra?.id_proveedor ?? null;

/** Valor comparable de un campo de cabecera (fecha de entrega como día). */
function valorCabecera(compra, campo) {
    if (campo === "id_proveedor") return idProveedorDe(compra);
    if (campo === "fecha_entrega") return diaCalendarioISO(compra?.fecha_entrega) || null;
    return vacioANulo(compra?.[campo]);
}

/** Cambios de cabecera respecto a la compra mostrada: { cambios, anteriores }. */
export function diferenciasCompra(compra, nuevos) {
    const cambios = {};
    const anteriores = {};
    CAMPOS_CABECERA.forEach((campo) => {
        if (!(campo in nuevos)) return;
        const antes = valorCabecera(compra, campo);
        const despues = campo === "fecha_entrega" ? diaCalendarioISO(nuevos[campo]) || null : vacioANulo(nuevos[campo]);
        if (String(antes ?? "") !== String(despues ?? "")) {
            cambios[campo] = despues;
            // Se envía el valor tal como lo tenía el registro (el backend compara sin depender del formato).
            anteriores[campo] = campo === "id_proveedor" ? antes : vacioANulo(compra?.[campo]);
        }
    });
    return { cambios, anteriores };
}

export const totalDetalles = (detalles = []) =>
    detalles.reduce((suma, d) => suma + Number(d.cantidad_solicitada || 0) * Number(d.precio_pedido || 0), 0);

/** Crea la compra en la cola. `nombreProveedor` solo es para la descripción. */
export async function encolarCrearCompra(datos, idUsuario, nombreProveedor) {
    const detalles = (datos.detalles || []).map((d) => ({ ...d, precio_pedido: String(d.precio_pedido) }));
    const operacion = await encolarOperacion({
        tipo: "crear_compra",
        datos: { ...datos, detalles },
        id_usuario: idUsuario,
        descripcion: `Compra a ${nombreProveedor || "proveedor"}, ${detalles.length} producto(s)`,
    });
    return { id_compra: idLocalDe(operacion.id_local) };
}

/**
 * Edita la cabecera de una compra en la cola (del servidor o creada sin conexión).
 * Devuelve false si no había cambios.
 */
export async function encolarEditarCompra(compra, datos, idUsuario) {
    const { cambios, anteriores } = diferenciasCompra(compra, datos);
    // Compra aún sin sincronizar: también se corrigen sus productos (en el servidor ya no se puede).
    if (esIdLocal(compra.id_compra) && Array.isArray(datos.detalles)) {
        cambios.detalles = datos.detalles.map((d) => ({ ...d, precio_pedido: String(d.precio_pedido) }));
    }
    if (!Object.keys(cambios).length) return false;
    const accion = cambios.estado_pedido === "cancelada" ? "cancelada" : Object.keys(cambios).join(", ");
    const descripcion = esIdLocal(compra.id_compra)
        ? `Compra sin sincronizar: ${accion}`
        : `Compra #${compra.id_compra}: ${accion}`;
    if (esIdLocal(compra.id_compra)) {
        await editarCreacionPendiente(compra.id_compra.slice("local:".length), cambios, idUsuario, descripcion);
        return true;
    }
    await encolarOperacion({
        tipo: "editar_compra",
        datos: cambios,
        objetivo: compra.id_compra,
        valores_anteriores: anteriores,
        id_usuario: idUsuario,
        descripcion,
    });
    return true;
}

function marca(operacion) {
    return { estado: operacion.estado, id_local: operacion.id_local, error: operacion.error?.mensaje || null };
}

/**
 * Compras del servidor con las operaciones sin sincronizar encima.
 * `proveedores`: lista (ya superpuesta) para mostrar el nombre del proveedor de las compras nuevas.
 * `filtros`: { id_proveedor, estado_pago, estado_recepcion } como useCompras.
 */
export function superponerCompras(lista, operaciones, proveedores = [], filtros = {}) {
    if (!Array.isArray(lista) || !operaciones?.length) return lista;
    const pendientes = operaciones.filter(sinAplicar);
    if (!pendientes.length) return lista;

    const nombres = new Map((proveedores || []).map((p) => [String(p.id_proveedor), p.nombre]));
    const proveedorDe = (id) => ({ id_proveedor: id, nombre: nombres.get(String(id)) || "Proveedor sin sincronizar" });
    const porId = new Map(lista.map((c) => [String(c.id_compra), { ...c }]));

    pendientes
        .filter((o) => o.tipo === "crear_compra")
        .forEach((o) => {
            const id = idLocalDe(o.id_local);
            const { id_proveedor, detalles = [], ...resto } = o.datos || {};
            const total = totalDetalles(detalles);
            porId.set(id, {
                ...resto,
                id_compra: id,
                proveedor: proveedorDe(id_proveedor),
                detalles,
                // Hora del dispositivo solo para mostrar: el servidor pondrá la suya (D3).
                fecha_pedido: o.fecha_dispositivo,
                fecha_recepcion: null,
                estado_pedido: resto.estado_pedido || "pendiente",
                estado_recepcion: "pendiente",
                estado_pago: "pendiente",
                total,
                total_pagado: 0,
                saldo_pendiente: total,
                _pendiente: marca(o),
            });
        });

    pendientes
        .filter((o) => o.tipo === "editar_compra")
        .forEach((o) => {
            const actual = porId.get(String(o.objetivo));
            if (!actual) return;
            const { id_proveedor, ...resto } = o.datos || {};
            porId.set(String(o.objetivo), {
                ...actual,
                ...resto,
                ...(id_proveedor !== undefined ? { proveedor: proveedorDe(id_proveedor) } : {}),
                _pendiente: marca(o),
            });
        });

    return [...porId.values()]
        .filter((c) => {
            if (!c._pendiente) return true;
            if (filtros.id_proveedor && String(idProveedorDe(c)) !== String(filtros.id_proveedor)) return false;
            if (filtros.estado_pago && c.estado_pago !== filtros.estado_pago) return false;
            if (filtros.estado_recepcion && c.estado_recepcion !== filtros.estado_recepcion) return false;
            return true;
        })
        .sort((a, b) => new Date(b.fecha_pedido || 0) - new Date(a.fecha_pedido || 0));
}

// ============================================================
// BORRADOR LOCAL DE NUEVA COMPRA
// ============================================================

const claveBorrador = (idUsuario) => `borrador_compra:${idUsuario ?? "anonimo"}`;

export function leerBorradorCompra(idUsuario) {
    try {
        const texto = localStorage.getItem(claveBorrador(idUsuario));
        return texto ? JSON.parse(texto) : null;
    } catch {
        return null;
    }
}

/** Guarda el borrador si tiene algo escrito; si está vacío lo borra. */
export function guardarBorradorCompra(idUsuario, { form, detalles }) {
    const conDatos =
        Boolean(form?.id_proveedor || form?.numero_factura?.trim() || form?.observaciones?.trim()) ||
        (detalles || []).some((d) => d.id_presentacion || d.precio_pedido);
    try {
        if (conDatos) {
            localStorage.setItem(claveBorrador(idUsuario), JSON.stringify({ form, detalles, guardado: Date.now() }));
        } else {
            localStorage.removeItem(claveBorrador(idUsuario));
        }
    } catch {
        // Sin almacenamiento local no hay borrador.
    }
}

export function borrarBorradorCompra(idUsuario) {
    try {
        localStorage.removeItem(claveBorrador(idUsuario));
    } catch {
        // Igual que arriba.
    }
}
