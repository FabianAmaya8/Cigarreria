import { useCallback, useEffect, useRef, useState } from "react";
import { buscarActualizacion } from "@/modulos/actualizaciones/servicios/actualizaciones.servicio";

const INTERVALO_MS = 6 * 60 * 60 * 1000;
const CLAVE_OMITIDA = "cigarreria.actualizacion.omitida";

function leerOmitida() {
    try {
        return localStorage.getItem(CLAVE_OMITIDA);
    } catch {
        return null;
    }
}

/**
 * Comprueba si hay actualización al iniciar, cada 6 horas y al recuperar la conexión si la última
 * comprobación falló. Sin conexión con el servidor no bloquea nada: la tienda sigue vendiendo.
 */
export function useActualizaciones() {
    const [actualizacion, setActualizacion] = useState(null);
    const [instalacion, setInstalacion] = useState({ estado: "inactiva", progreso: null, error: null });
    const [omitida, setOmitida] = useState(leerOmitida);
    const [pospuesta, setPospuesta] = useState(null);
    const [avisoCerrado, setAvisoCerrado] = useState(null);
    const buscando = useRef(false);
    const instalando = useRef(false);
    const ultimaFallo = useRef(false);

    const buscar = useCallback(async () => {
        if (buscando.current || instalando.current) return;
        buscando.current = true;
        try {
            const encontrada = await buscarActualizacion();
            ultimaFallo.current = false;
            // Si la política cambió (p. ej. a obligatoria) se refleja; si ya no hay versión nueva, se quita.
            setActualizacion(encontrada);
        } catch (error) {
            // Sin conexión o servidor caído: se conserva lo que ya se sabía y se reintenta al reconectar.
            ultimaFallo.current = true;
            console.warn("No se pudo comprobar si hay actualizaciones:", error);
        } finally {
            buscando.current = false;
        }
    }, []);

    useEffect(() => {
        buscar();
        const intervalo = setInterval(buscar, INTERVALO_MS);
        const alConectar = () => {
            if (ultimaFallo.current) buscar();
        };
        window.addEventListener("online", alConectar);
        return () => {
            clearInterval(intervalo);
            window.removeEventListener("online", alConectar);
        };
    }, [buscar]);

    const instalar = useCallback(async () => {
        if (!actualizacion || instalando.current) return;
        instalando.current = true;
        setInstalacion({ estado: "descargando", progreso: null, error: null });
        try {
            await actualizacion.instalar((progreso) => setInstalacion((previo) => ({ ...previo, progreso })));
            // En escritorio la app se reinicia; en Android queda abierta la descarga del APK.
            setInstalacion({ estado: actualizacion.tipo === "android" ? "abierta" : "terminada", progreso: null, error: null });
        } catch (error) {
            setInstalacion({ estado: "error", progreso: null, error: error?.message || String(error) });
        } finally {
            instalando.current = false;
        }
    }, [actualizacion]);

    const omitir = useCallback(() => {
        if (!actualizacion) return;
        try {
            localStorage.setItem(CLAVE_OMITIDA, actualizacion.version);
        } catch {
            // Sin almacenamiento local solo dura esta sesión.
        }
        setOmitida(actualizacion.version);
    }, [actualizacion]);

    const posponer = useCallback(() => actualizacion && setPospuesta(actualizacion.version), [actualizacion]);
    const cerrarAviso = useCallback(() => actualizacion && setAvisoCerrado(actualizacion.version), [actualizacion]);

    return { actualizacion, instalacion, omitida, pospuesta, avisoCerrado, instalar, omitir, posponer, cerrarAviso, buscar };
}
