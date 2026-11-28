import { useTema } from "@/compartido/contextos/ContextoTema";
import { Sun, Moon } from "lucide-react";
import styles from "@/compartido/componentes/BotonTema.module.scss";

export default function BotonTema() {
    const { theme, toggleTheme } = useTema();

    return (
        <button
            onClick={toggleTheme}
            type="button"
            className={styles.themeButton}
            aria-label="Cambiar tema"
        >
            {theme === "claro" ? (
                <Sun size={40} />
            ) : (
                <Moon size={40} />
            )}
        </button>
    );
}