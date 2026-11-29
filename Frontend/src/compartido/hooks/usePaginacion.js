import { useState } from "react";

/**
 * Paginación en el navegador para listas ya cargadas.
 * `reinicio`: cualquier valor que, al cambiar (p. ej. los filtros), vuelve a la página 1.
 */
export function usePaginacion(items, porPaginaInicial = 12, reinicio = "") {
    const [estado, setEstado] = useState({ pagina: 1, porPagina: porPaginaInicial, reinicio });

    // Ajuste durante el render (patrón recomendado por React): sin efectos extra.
    if (estado.reinicio !== reinicio) {
        setEstado((previo) => ({ ...previo, pagina: 1, reinicio }));
    }

    const total = items.length;
    const paginas = Math.max(1, Math.ceil(total / estado.porPagina));
    const pagina = Math.min(estado.pagina, paginas);
    const inicio = (pagina - 1) * estado.porPagina;

    return {
        pagina,
        paginas,
        total,
        porPagina: estado.porPagina,
        visibles: items.slice(inicio, inicio + estado.porPagina),
        irA: (nueva) => setEstado((previo) => ({ ...previo, pagina: nueva })),
        cambiarPorPagina: (cantidad) => setEstado((previo) => ({ ...previo, porPagina: cantidad, pagina: 1 })),
    };
}
