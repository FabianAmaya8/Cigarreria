import { useCallback, useState } from "react";
import EscanerCodigoBarras from "@/compartido/componentes/EscanerCodigoBarras";
import styles from "@/compartido/componentes/EscanerCodigoBarras.module.scss";

/**
 * Botón que abre la cámara para leer un código de barras.
 * Al leerlo cierra el escáner y llama a `alDetectar(codigo)`.
 */
export default function BotonEscaner({ alDetectar, disabled = false }) {
    const [escaneando, setEscaneando] = useState(false);
    const cerrar = useCallback(() => setEscaneando(false), []);

    return (
        <>
            <button
                type="button"
                className={styles.botonCamara}
                onClick={() => setEscaneando(true)}
                disabled={disabled}
                title="Escanear con la cámara"
                aria-label="Escanear código de barras con la cámara"
            >
                <i className="bx bx-barcode-reader" aria-hidden="true" />
            </button>
            {escaneando && (
                <EscanerCodigoBarras
                    alDetectar={(codigo) => {
                        cerrar();
                        alDetectar(codigo);
                    }}
                    alCerrar={cerrar}
                />
            )}
        </>
    );
}
