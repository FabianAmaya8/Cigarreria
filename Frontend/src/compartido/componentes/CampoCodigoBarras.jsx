import { useCallback, useState } from "react";
import EscanerCodigoBarras from "@/compartido/componentes/EscanerCodigoBarras";
import styles from "@/compartido/componentes/EscanerCodigoBarras.module.scss";

/**
 * Input de código de barras con un botón que abre la cámara para escanearlo.
 * - `name`, `value`, `onChange`, `placeholder`, `disabled`: como en un input normal.
 * - Al escanear se emite un `onChange` con el código leído (mismo formato que al escribir).
 * - Los lectores USB/Bluetooth «escriben» el código y presionan Enter: aquí Enter no envía
 *   el formulario, solo deja el código en el campo.
 */
export default function CampoCodigoBarras({ name, value, onChange, placeholder, disabled = false }) {
    const [escaneando, setEscaneando] = useState(false);

    const cerrar = useCallback(() => setEscaneando(false), []);
    const alDetectar = useCallback(
        (codigo) => {
            setEscaneando(false);
            onChange({ target: { name, value: codigo, type: "text" } });
        },
        [name, onChange],
    );

    return (
        <div className={styles.campo}>
            <input
                type="text"
                name={name}
                value={value}
                onChange={onChange}
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                placeholder={placeholder}
                disabled={disabled}
                autoComplete="off"
            />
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
            {escaneando && <EscanerCodigoBarras alDetectar={alDetectar} alCerrar={cerrar} />}
        </div>
    );
}
