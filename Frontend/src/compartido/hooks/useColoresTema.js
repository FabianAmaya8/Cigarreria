import { useEffect, useState } from "react";

/**
 * Lee variables CSS del tema activo (Global.Claro.scss / Global.Oscuro.scss)
 * para librerías que dibujan en <canvas> y no entienden `var(--x)`, como Chart.js.
 *
 * Se actualiza al cambiar `data-theme` en <body>. Se observa el atributo en vez
 * de depender del contexto de tema porque el proveedor lo aplica en un efecto
 * que corre después de los efectos de los componentes hijos.
 */
function leerVariables(variables) {
    if (typeof document === "undefined") return {};
    const estilos = getComputedStyle(document.body);
    return Object.fromEntries(variables.map((v) => [v, estilos.getPropertyValue(v).trim()]));
}

export function useColoresTema(variables) {
    const clave = variables.join("|");
    const [colores, setColores] = useState(() => leerVariables(variables));

    useEffect(() => {
        const lista = clave.split("|");
        const actualizar = () => setColores(leerVariables(lista));
        actualizar();
        const observador = new MutationObserver(actualizar);
        observador.observe(document.body, { attributes: true, attributeFilter: ["data-theme"] });
        return () => observador.disconnect();
    }, [clave]);

    return colores;
}

/** Aplica transparencia a un color hexadecimal del tema (#rgb o #rrggbb). */
export function conAlfa(color, alfa) {
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color || "");
    if (!hex) return color;
    const valor = hex[1].length === 3 ? hex[1].replace(/./g, "$&$&") : hex[1];
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(valor.slice(i, i + 2), 16));
    return `rgba(${r}, ${g}, ${b}, ${alfa})`;
}
