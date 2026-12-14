import {
    ESTADOS,
    editarCreacionPendiente,
    encolarOperacion,
    esIdLocal,
    idLocalDe,
} from "@/compartido/servicios/colaOperaciones";

/**
 * Proveedores sin conexión (PLAN_OFFLINE.md, fase B3).
 * - Crear y editar van a la cola de operaciones (compartido/servicios/colaOperaciones.js).
 * - Las listas muestran lo pendiente encima de lo del servidor, con `_pendiente`.
 * - Los terceros de Recargas y Chance solo se crean o cambian de tipo con conexión (sección 3).
 */

export const CAMPOS_PROVEEDOR = [
    "nombre", "nit", "telefono", "correo", "direccion", "ciudad", "pais", "observaciones", "activo", "id_caja_tercero",
];

const sinAplicar = (o) => o.estado !== ESTADOS.APLICADA;
const vacioANulo = (v) => (v === "" || v === undefined ? null : v);

/** Datos que cambiaron respecto al proveedor mostrado: { cambios, anteriores }. */
export function diferenciasProveedor(actual, nuevos) {
    const cambios = {};
    const anteriores = {};
    CAMPOS_PROVEEDOR.forEach((campo) => {
        if (!(campo in nuevos)) return;
        const antes = vacioANulo(actual?.[campo]);
        const despues = vacioANulo(nuevos[campo]);
        if (String(antes ?? "") !== String(despues ?? "")) {
            cambios[campo] = despues;
            anteriores[campo] = antes;
        }
    });
    return { cambios, anteriores };
}

/** Crea el proveedor en la cola. Devuelve el proveedor tal como se mostrará. */
export async function encolarCrearProveedor(datos, idUsuario) {
    if (datos.id_caja_tercero) {
        throw new Error("Los terceros de Recargas y Chance solo se pueden crear con conexión.");
    }
    const { id_caja_tercero: _tercero, ...resto } = datos;
    const operacion = await encolarOperacion({
        tipo: "crear_proveedor",
        datos: resto,
        id_usuario: idUsuario,
        descripcion: `Proveedor «${datos.nombre}»`,
    });
    return { ...resto, id_proveedor: idLocalDe(operacion.id_local) };
}

/** Edita en la cola un proveedor (del servidor o creado sin conexión). Devuelve si hubo cambios. */
export async function encolarEditarProveedor(proveedor, datos, idUsuario) {
    const { cambios, anteriores } = diferenciasProveedor(proveedor, datos);
    if (!Object.keys(cambios).length) return false;
    if ("id_caja_tercero" in cambios) {
        throw new Error("El tipo de proveedor (productos o tercero) solo se puede cambiar con conexión.");
    }
    const descripcion = `Proveedor «${cambios.nombre || proveedor.nombre}»: ${Object.keys(cambios).join(", ")}`;
    if (esIdLocal(proveedor.id_proveedor)) {
        await editarCreacionPendiente(proveedor.id_proveedor.slice("local:".length), cambios, idUsuario, descripcion);
        return true;
    }
    await encolarOperacion({
        tipo: "editar_proveedor",
        datos: cambios,
        objetivo: proveedor.id_proveedor,
        valores_anteriores: anteriores,
        id_usuario: idUsuario,
        descripcion,
    });
    return true;
}

function marca(operacion) {
    return { estado: operacion.estado, id_local: operacion.id_local, error: operacion.error?.mensaje || null };
}

const normalizar = (texto) =>
    String(texto || "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase();

/**
 * Proveedores del servidor con las operaciones sin sincronizar encima.
 * Filtros como useProveedores: { buscar, activo, tipo }.
 */
export function superponerProveedores(lista, operaciones, { buscar = "", activo, tipo } = {}) {
    if (!Array.isArray(lista) || !operaciones?.length) return lista;
    const pendientes = operaciones.filter(sinAplicar);
    if (!pendientes.length) return lista;

    const porId = new Map(lista.map((p) => [String(p.id_proveedor), { ...p }]));

    // Creados sin conexión (los terceros nunca van a la cola).
    if (tipo !== "terceros") {
        pendientes
            .filter((o) => o.tipo === "crear_proveedor")
            .forEach((o) => {
                const id = idLocalDe(o.id_local);
                porId.set(id, {
                    activo: true,
                    id_caja_tercero: null,
                    ...o.datos,
                    id_proveedor: id,
                    _pendiente: marca(o),
                });
            });
    }

    // Ediciones sin sincronizar, en orden.
    pendientes
        .filter((o) => o.tipo === "editar_proveedor")
        .forEach((o) => {
            const actual = porId.get(String(o.objetivo));
            if (actual) porId.set(String(o.objetivo), { ...actual, ...o.datos, _pendiente: marca(o) });
        });

    const termino = normalizar(buscar.trim());
    // Los creados sin conexión, primero (los más recientes arriba).
    const valores = [...porId.values()];
    const nuevos = valores.filter((p) => esIdLocal(p.id_proveedor)).reverse();
    return [...nuevos, ...valores.filter((p) => !esIdLocal(p.id_proveedor))].filter((p) => {
        if (!p._pendiente) return true;
        if (activo !== undefined && activo !== null && Boolean(p.activo) !== Boolean(activo)) return false;
        if (!termino) return true;
        return [p.nombre, p.nit, p.telefono, p.correo].some((v) => normalizar(v).includes(termino));
    });
}
