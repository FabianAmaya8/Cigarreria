import navegacion from "@/app/navegacion.json";
import menuInventarioJson from "@/app/menu-inventario.json";
import menuFinanzasJson from "@/app/menu-finanzas.json";
import menuAdminJson from "@/app/menu-admin.json";
import menuVentasJson from "@/app/menu-ventas.json";
import { esTauri } from "@/compartido/utilidades/plataforma";

/**
 * Menús de la app (decisiones D1 y G1).
 *  - `navegacion.json`: primer nivel (encabezado, barra lateral y tarjetas de inicio).
 *  - `menu-*.json`: submenús. Un ítem de navegación con `"submenu": "inventario"`
 *    despliega en la barra lateral las rutas de `menu-inventario.json`.
 *    Un ítem de submenú con `"soloApp": true` solo aparece en la app instalada (Tauri).
 */
function filtrarMenu(menu) {
    const app = esTauri();
    return menu
        .map((grupo) => ({ ...grupo, items: grupo.items.filter((item) => app || !item.soloApp) }))
        .filter((grupo) => grupo.items.length > 0);
}

const menuInventario = filtrarMenu(menuInventarioJson);
const menuFinanzas = filtrarMenu(menuFinanzasJson);
const menuAdmin = filtrarMenu(menuAdminJson);
const menuVentas = filtrarMenu(menuVentasJson);

export const SUBMENUS = {
    ventas: menuVentas,
    inventario: menuInventario,
    finanzas: menuFinanzas,
    admin: menuAdmin,
};

export { navegacion, menuInventario, menuFinanzas, menuAdmin, menuVentas };

/** ¿El ítem se muestra a este usuario? Respeta `roles` y `auth` del JSON. */
export function itemVisible(item, { autenticado, rol }) {
    const rolOk = item.roles === "all" || (Array.isArray(item.roles) && item.roles.includes(rol));
    const authOk =
        item.auth === "any" ||
        (item.auth === true && autenticado) ||
        (item.auth === false && !autenticado);
    return rolOk && authOk;
}

/**
 * Ítems de navegación visibles para el usuario.
 * @param {"encabezado"|"tarjetas"|"lateral"} [lugar]
 *   encabezado → `navBar: true`; tarjetas → `tarea: true`;
 *   lateral → todos menos los que tengan `lateral: false`.
 */
export function itemsNavegacion(sesion, lugar = "lateral") {
    return navegacion.filter((item) => {
        if (!itemVisible(item, sesion)) return false;
        if (lugar === "encabezado") return item.navBar === true;
        if (lugar === "tarjetas") return item.tarea === true;
        return item.lateral !== false;
    });
}

/** Grupos del submenú de un ítem (o [] si no tiene). */
export function gruposSubmenu(item) {
    return (item?.submenu && SUBMENUS[item.submenu]) || [];
}

/** ¿La ruta actual pertenece a este ítem o a alguna ruta de su submenú? */
export function rutaPerteneceA(item, ruta) {
    const actual = ruta.toLowerCase();
    const coincide = (destino) => {
        const base = destino.toLowerCase();
        return base === "/" ? actual === "/" : actual === base || actual.startsWith(`${base}/`);
    };
    if (coincide(item.ruta)) return true;
    return gruposSubmenu(item).some((grupo) => grupo.items.some((sub) => coincide(sub.ruta)));
}
