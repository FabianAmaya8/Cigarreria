import styles from "@/modulos/pos/estilos/Mesas.module.scss";

export default function BotonMesa({ id, activa, onClick, label }) {
    return (
        <button
            className={activa ? styles.activa : styles.mesa}
            onClick={onClick}
        >
            {label || `Mesa ${id}`}
        </button>
    );
}
