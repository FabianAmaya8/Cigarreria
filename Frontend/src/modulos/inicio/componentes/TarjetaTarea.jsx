import { NavLink } from "react-router-dom";
import stylesInicio from "@/modulos/inicio/estilos/Inicio.module.scss";

export function TarjetaTarea({ icon, nombre, descripcion, ruta }) {
    return (
        <article className={stylesInicio.tareaCard}>
            <NavLink to={ruta} className={stylesInicio.tareaLink}>
                <span className={stylesInicio.tareaIconWrapper}>
                    <i className={icon}></i>
                </span>
                <h3 className={stylesInicio.tareaTitle}>{nombre}</h3>
            </NavLink>
            <p className={stylesInicio.tareaDescription}>{descripcion}</p>
        </article>
    );
}
