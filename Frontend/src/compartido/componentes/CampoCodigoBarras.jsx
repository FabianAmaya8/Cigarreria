import BotonEscaner from "@/compartido/componentes/BotonEscaner";
import styles from "@/compartido/componentes/EscanerCodigoBarras.module.scss";

/**
 * Input de código de barras con un botón que abre la cámara para escanearlo.
 * - `name`, `value`, `onChange`, `placeholder`, `disabled`: como en un input normal.
 * - Al escanear se emite un `onChange` con el código leído (mismo formato que al escribir).
 * - Los lectores USB/Bluetooth «escriben» el código y presionan Enter: aquí Enter no envía
 *   el formulario, solo deja el código en el campo.
 */
export default function CampoCodigoBarras({ name, value, onChange, placeholder, disabled = false }) {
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
            <BotonEscaner
                disabled={disabled}
                alDetectar={(codigo) => onChange({ target: { name, value: codigo, type: "text" } })}
            />
        </div>
    );
}
