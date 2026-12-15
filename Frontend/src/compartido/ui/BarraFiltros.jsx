import { useState } from "react";
import BotonEscaner from "@/compartido/componentes/BotonEscaner";
import styles from "@/compartido/ui/BarraFiltros.module.scss";

/**
 * Barra de filtros compacta (decisión A5): en escritorio ocupa una sola fila;
 * en móvil los filtros se pliegan tras el botón "Filtros".
 * `children` son los controles de filtro (select, interruptores...);
 * `alEscanear(codigo)` agrega junto al buscador el botón de la cámara; al leer un código
 * se despliegan los filtros para que se vea cuál quedó aplicado.
 * `acciones` son botones a la derecha (p. ej. "Crear producto").
 */
export default function BarraFiltros({
    busqueda,
    alBuscar,
    alEscanear,
    placeholder = "Buscar...",
    activos = 0,
    alLimpiar,
    acciones,
    children,
}) {
    const [abiertos, setAbiertos] = useState(false);

    return (
        <div className={styles.barra}>
            {alBuscar && (
                <label className={styles.buscador}>
                    <i className="bx bx-search" aria-hidden="true" />
                    <input
                        type="search"
                        value={busqueda}
                        onChange={(evento) => alBuscar(evento.target.value)}
                        placeholder={placeholder}
                        aria-label={placeholder}
                    />
                </label>
            )}

            {alEscanear && (
                <BotonEscaner
                    alDetectar={(codigo) => {
                        setAbiertos(true);
                        alEscanear(codigo);
                    }}
                />
            )}

            {children && (
                <button
                    type="button"
                    className={styles.botonFiltros}
                    onClick={() => setAbiertos((valor) => !valor)}
                    aria-expanded={abiertos}
                >
                    <i className="bx bx-filter-alt" aria-hidden="true" />
                    Filtros
                    {activos > 0 && <span className={styles.contador}>{activos}</span>}
                </button>
            )}

            {children && (
                <div className={`${styles.filtros} ${abiertos ? styles.abiertos : ""}`}>
                    {children}
                    {alLimpiar && activos > 0 && (
                        <button type="button" className={styles.limpiar} onClick={alLimpiar}>
                            <i className="bx bx-x" aria-hidden="true" />
                            Limpiar
                        </button>
                    )}
                </div>
            )}

            {acciones && <div className={styles.acciones}>{acciones}</div>}
        </div>
    );
}

/** Interruptor compacto para la barra de filtros. */
export function FiltroInterruptor({ etiqueta, activo, alCambiar }) {
    return (
        <label className={`${styles.chip} ${activo ? styles.chipActivo : ""}`}>
            <input type="checkbox" checked={activo} onChange={(evento) => alCambiar(evento.target.checked)} />
            {etiqueta}
        </label>
    );
}
