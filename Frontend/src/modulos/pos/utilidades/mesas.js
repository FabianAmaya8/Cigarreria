import { aFecha } from "@/compartido/utilidades/fechas";
import { POS_CONFIG } from "@/modulos/pos/configuracion/pos.configuracion";

/**
 * Tiempo transcurrido desde una fecha del backend (UTC), en texto corto:
 * "recién", "12 min", "1 h 05 min", "2 d 3 h".
 */
export function tiempoTranscurrido(valor, ahora = Date.now()) {
    const fecha = aFecha(valor);
    if (!fecha) return "—";

    const minutos = Math.max(0, Math.floor((ahora - fecha.getTime()) / 60000));
    if (minutos < 1) return "recién";
    if (minutos < 60) return `${minutos} min`;

    const horas = Math.floor(minutos / 60);
    if (horas < 24) return `${horas} h ${String(minutos % 60).padStart(2, "0")} min`;

    return `${Math.floor(horas / 24)} d ${horas % 24} h`;
}

/** "Mesa 3" o "Mesa 3 · Don Pedro". La mesa rápida se llama "Mesa rápida". */
export function nombreMesa(mesa) {
    if (!mesa) return "";
    if (mesa.id_mesa === POS_CONFIG.MESA_RAPIDA_ID) return "Mesa rápida";
    return mesa.apodo ? `Mesa ${mesa.id_mesa} · ${mesa.apodo}` : `Mesa ${mesa.id_mesa}`;
}

/**
 * Mesas normales para la vista y el selector: las fijas del local
 * (1..CANTIDAD_MESAS) más las abiertas con otro número, sin la mesa rápida.
 * Las que no están en Redis aparecen como disponibles.
 */
export function mesasDelLocal(abiertas = []) {
    const porId = new Map(
        abiertas
            .filter((m) => m.id_mesa !== POS_CONFIG.MESA_RAPIDA_ID)
            .map((m) => [m.id_mesa, m])
    );

    for (let id = 1; id <= POS_CONFIG.CANTIDAD_MESAS; id += 1) {
        if (!porId.has(id)) {
            porId.set(id, { id_mesa: id, ocupada: false, total: 0, cantidad_items: 0, cantidad_rondas: 0 });
        }
    }

    return [...porId.values()].sort((a, b) => a.id_mesa - b.id_mesa);
}

/** Primer número de mesa libre (ni abierta en Redis ni creada localmente). */
export function primeraMesaLibre(idsOcupados) {
    const usados = new Set(idsOcupados);
    let id = POS_CONFIG.MESA_INICIAL_ID;
    while (usados.has(id) || id === POS_CONFIG.MESA_RAPIDA_ID) id += 1;
    return id;
}

/** Clave única para registrar una ronda una sola vez (también fuera de HTTPS). */
export function claveUnica() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
