import Select from "react-select";
import { Link } from "react-router-dom";
import { CirclePlus, Pencil, LayoutGrid } from "lucide-react";
import styles from "@/modulos/pos/estilos/Mesas.module.scss";
import { estilosSelect } from "@/compartido/utilidades/estilosSelect";
import { formatMoney } from "@/compartido/utilidades/formato";
import { POS_CONFIG } from "@/modulos/pos/configuracion/pos.configuracion";
import { mesasDelLocal, nombreMesa } from "@/modulos/pos/utilidades/mesas";

/**
 * Selector desplegable de mesas del POS (reemplaza la barra de botones).
 * La mesa rápida va en su propio grupo, separada de las mesas normales.
 */
export default function SelectorMesa({ mesas, mesaActiva, mesaActual, cambiarMesa, onNuevaMesa, onApodo }) {
    const { HOTKEYS, MESA_RAPIDA_ID } = POS_CONFIG;
    const esRapida = mesaActiva === MESA_RAPIDA_ID;

    const normales = mesasDelLocal(mesas);
    if (!esRapida && !normales.some((m) => m.id_mesa === mesaActiva)) {
        normales.push({ id_mesa: mesaActiva, ocupada: false, total: 0, cantidad_items: 0 });
    }

    const rapida = mesas.find((m) => m.id_mesa === MESA_RAPIDA_ID) || { id_mesa: MESA_RAPIDA_ID, total: 0, cantidad_items: 0 };
    const aOpcion = (m) => ({ value: m.id_mesa, mesa: m });

    const grupos = [
        { label: "Mostrador", options: [aOpcion(rapida)] },
        { label: "Mesas", options: normales.map(aOpcion) },
    ];

    const opciones = grupos.flatMap((g) => g.options);
    // El apodo y el total de la mesa activa salen de la mesa cargada (más reciente que el listado).
    const seleccion = opciones.find((o) => o.value === mesaActiva);
    const valor = seleccion && mesaActual ? { ...seleccion, mesa: { ...seleccion.mesa, ...resumenActual(mesaActual) } } : seleccion;

    return (
        <div className={styles.selector}>
            <label className={styles.selectorTitulo} htmlFor="selector-mesa">
                Mesa
                <span>
                    <kbd className={styles.hotkey}>{HOTKEYS.MESA_ANTERIOR.key}</kbd>
                    <kbd className={styles.hotkey}>{HOTKEYS.MESA_SIGUIENTE.key}</kbd>
                </span>
            </label>

            <Select
                inputId="selector-mesa"
                options={grupos}
                value={valor}
                onChange={(opcion) => opcion && cambiarMesa(opcion.value)}
                formatOptionLabel={(opcion, { context }) => <EtiquetaMesa mesa={opcion.mesa} compacta={context === "value"} />}
                formatGroupLabel={(grupo) => <span className={styles.grupoMesas}>{grupo.label}</span>}
                isSearchable={false}
                classNamePrefix="react-select"
                styles={estilosSelect}
                menuPortalTarget={document.body}
                noOptionsMessage={() => "Sin mesas"}
            />

            <div className={styles.selectorAcciones}>
                <button type="button" onClick={onNuevaMesa} title="Abrir la primera mesa libre">
                    <CirclePlus size={18} />
                    <span>Nueva</span>
                    <kbd className={styles.hotkey}>{HOTKEYS.NUEVA_MESA.key}</kbd>
                </button>

                <button
                    type="button"
                    onClick={() => cambiarMesa(MESA_RAPIDA_ID)}
                    className={esRapida ? styles.rapidaActiva : undefined}
                    title="Cobro inmediato en mostrador"
                >
                    <span>Rápida</span>
                    <kbd className={styles.hotkey}>{HOTKEYS.MESA_RAPIDA.key}</kbd>
                </button>

                <button type="button" onClick={onApodo} disabled={esRapida} title={esRapida ? "La mesa rápida no tiene apodo" : "Poner o cambiar el apodo"}>
                    <Pencil size={16} />
                    <span>Apodo</span>
                </button>

                <Link to="/mesas" className={styles.enlaceMesas} title="Ver todas las mesas y sus rondas">
                    <LayoutGrid size={16} />
                    <span>Mesas</span>
                </Link>
            </div>
        </div>
    );
}

function resumenActual(mesa) {
    return {
        apodo: mesa.apodo,
        total: mesa.total || 0,
        cantidad_items: (mesa.productos || []).reduce((suma, p) => suma + (p.cantidad || 0), 0),
    };
}

function EtiquetaMesa({ mesa, compacta }) {
    const ocupada = mesa.ocupada || mesa.total > 0 || mesa.cantidad_items > 0;
    const rapida = mesa.id_mesa === POS_CONFIG.MESA_RAPIDA_ID;

    return (
        <span className={styles.opcionMesa}>
            <span className={styles.opcionNombre}>
                {!rapida && <i className={ocupada ? styles.puntoOcupada : styles.puntoLibre} aria-hidden="true" />}
                {nombreMesa(mesa)}
            </span>
            <span className={styles.opcionDetalle}>
                {ocupada
                    ? `${formatMoney(mesa.total)}${compacta ? "" : ` · ${mesa.cantidad_items} prod.`}`
                    : rapida ? "" : "Disponible"}
            </span>
        </span>
    );
}
