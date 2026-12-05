import { useEffect, useState } from "react";

/** Hora actual que se actualiza cada `intervalo` ms (para los tiempos transcurridos). */
export default function useAhora(intervalo = 30000) {
    const [ahora, setAhora] = useState(() => Date.now());

    useEffect(() => {
        const id = setInterval(() => setAhora(Date.now()), intervalo);
        return () => clearInterval(id);
    }, [intervalo]);

    return ahora;
}
