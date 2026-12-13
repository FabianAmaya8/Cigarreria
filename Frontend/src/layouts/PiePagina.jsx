import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { Hourglass } from 'ldrs/react'
import { CalendarClock } from 'lucide-react';
import useContador from "@/compartido/hooks/useContador";
import styles from "@/layouts/estilos/Layout.module.scss";
import BotonTema from "@/compartido/componentes/BotonTema";
import { formatoHora } from "@/compartido/utilidades/fechas";

// Versión de package.json, incluida al compilar (vite.config.js).
const VERSION_APP = import.meta.env.VITE_VERSION_APP;

function PiePagina() {
    const { isAuthenticated , user } = useSesion();
    const contador = useContador(user?.exp);
    
    return (
        <footer className={styles.footer}>
            <div className={styles["footer-container"]}>
                <p className={styles["footer-brand"]}>
                    Cigarrería JJ ©
                    {VERSION_APP && <span className={styles["footer-version"]}>Versión {VERSION_APP}</span>}
                </p>

                {isAuthenticated ? (
                    <div className={styles["footer-contador"]}>
                        <div className={styles["footer-tiempo"]}>
                            <Hourglass size={32} speed={4} color="var(--rojo-400)" />
                            <span>
                                Tiempo restante <br />
                                {contador.dias}d {contador.horas}h {contador.minutos}m
                            </span>
                            <Hourglass size={32} speed={4} color="var(--rojo-400)" />
                        </div>
                        <div className={styles["footer-tiempo"]}>
                            <CalendarClock size={32} color="var(--rojo-400)" />
                            <span>
                                Cierre de sesión <br />
                                {formatoHora(contador.fechaObjetivo)}
                            </span>
                            <CalendarClock size={32} color="var(--rojo-400)" />
                        </div>
                    </div>
                ) : null}

                <BotonTema />
            </div>
        </footer>
    );
}

export default PiePagina;
