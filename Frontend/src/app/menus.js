import navegacion from "@/app/navegacion.json";
import menuInventario from "@/app/menu-inventario.json";
import menuFinanzas from "@/app/menu-finanzas.json";
import menuAdmin from "@/app/menu-admin.json";
import menuVentas from "@/app/menu-ventas.json";

/**
 * Menús de la app (decisiones D1 y G1).
 *  - `navegacion.json`: primer nivel (encabezado, barra lateral y tarjetas de inicio).
 *  - `menu-*.json`: submenús. Un ítem de navegación con `"submenu": "inventario"`
 *    despliega en la barra lateral las rutas de `menu-inventario.json`.
 */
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
