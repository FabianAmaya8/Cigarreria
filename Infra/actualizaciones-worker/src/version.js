// Versiones mayor.menor.parche (las mismas que Frontend/package.json) y política de actualización.

const PATRON_VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

export const POLITICAS = ['opcional', 'recomendada', 'obligatoria'];

/** Devuelve [mayor, menor, parche] o null si el texto no es una versión válida. */
export function leerVersion(texto) {
    if (typeof texto !== 'string') return null;
    const partes = PATRON_VERSION.exec(texto);
    return partes ? partes.slice(1).map(Number) : null;
}

export function esVersion(texto) {
    return leerVersion(texto) !== null;
}

/** Negativo si a < b, 0 si son iguales, positivo si a > b. Ambas deben ser válidas. */
export function compararVersiones(a, b) {
    const va = leerVersion(a);
    const vb = leerVersion(b);
    if (!va || !vb) throw new Error(`Versión inválida: ${va ? b : a}`);
    for (let i = 0; i < 3; i++) {
        if (va[i] !== vb[i]) return va[i] - vb[i];
    }
    return 0;
}

/**
 * Política que se aplica a una app instalada con `versionActual`:
 * obligatoria si el Release lo es, si la app está por debajo de su `version_minima` o por debajo
 * del interruptor global; en otro caso, la política con que se publicó el Release.
 */
export function politicaEfectiva(manifiesto, versionActual, versionMinimaGlobal) {
    if (manifiesto.politica === 'obligatoria') return 'obligatoria';
    if (manifiesto.version_minima && compararVersiones(versionActual, manifiesto.version_minima) < 0) {
        return 'obligatoria';
    }
    if (versionMinimaGlobal && compararVersiones(versionActual, versionMinimaGlobal) < 0) {
        return 'obligatoria';
    }
    return manifiesto.politica;
}
