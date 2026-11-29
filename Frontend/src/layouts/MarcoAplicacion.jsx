import { useState } from "react";
import Encabezado from "@/layouts/Encabezado";
import PiePagina from "@/layouts/PiePagina";
import BarraLateral from "@/layouts/BarraLateral";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import styles from "@/layouts/estilos/BarraLateral.module.scss";

const CLAVE_BARRA_FIJADA = "cigarreria.barraFijada";

function leerBarraFijada() {
    try {
        return localStorage.getItem(CLAVE_BARRA_FIJADA) === "1";
    } catch {
        return false;
    }
}

/**
 * Estructura común de las páginas: encabezado, barra lateral (solo con sesión
 * iniciada) y contenido con el pie de página. El POS no la usa (pantalla completa).
 */
export default function MarcoAplicacion({ children }) {
    const { isAuthenticated } = useSesion();
    const [fijada, setFijada] = useState(leerBarraFijada);

    const cambiarFijada = (valor) => {
        setFijada(valor);
        try {
            localStorage.setItem(CLAVE_BARRA_FIJADA, valor ? "1" : "0");
        } catch {
            // Sin almacenamiento local: la preferencia dura solo esta visita.
        }
    };

    const clases = [
        styles.cuerpo,
        isAuthenticated ? styles.conBarra : "",
        isAuthenticated && fijada ? styles.conBarraFijada : "",
    ].join(" ");

    return (
        <>
            <Encabezado />
            <div className={clases}>
                {isAuthenticated && <BarraLateral fijada={fijada} alCambiarFijada={cambiarFijada} />}
                <div className={styles.contenido}>
                    {children}
                    <PiePagina />
                </div>
            </div>
        </>
    );
}
