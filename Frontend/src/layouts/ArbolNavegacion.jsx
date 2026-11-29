import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { gruposSubmenu, itemsNavegacion, rutaPerteneceA } from "@/app/menus";
import styles from "@/layouts/estilos/BarraLateral.module.scss";

const claseEnlace = ({ isActive }) => `${styles.enlace} ${isActive ? styles.activo : ""}`;
const claseSubEnlace = ({ isActive }) => `${styles.subEnlace} ${isActive ? styles.activo : ""}`;

/**
 * Árbol de navegación leído de `navegacion.json` y sus submenús (`menu-*.json`).
 * Lo usan la barra lateral (escritorio) y el menú desplegable del encabezado (móvil).
 */
export default function ArbolNavegacion({ alNavegar }) {
    const { isAuthenticated, user } = useSesion();
    const { pathname } = useLocation();
    // Grupos abiertos o cerrados a mano; si no se han tocado, se abre el de la ruta actual.
    const [abiertos, setAbiertos] = useState({});

    const items = itemsNavegacion({ autenticado: isAuthenticated, rol: user?.rol }, "lateral");

    return (
        <ul className={styles.lista}>
            {items.map((item) => {
                const clave = `${item.ruta}-${item.texto}`;
                const grupos = gruposSubmenu(item);

                if (!grupos.length) {
                    return (
                        <li key={clave}>
                            <NavLink to={item.ruta} end className={claseEnlace} title={item.texto} onClick={alNavegar}>
                                <i className={item.icon} aria-hidden="true" />
                                <span className={styles.texto}>{item.texto}</span>
                            </NavLink>
                        </li>
                    );
                }

                const contieneActiva = rutaPerteneceA(item, pathname);
                const abierto = abiertos[item.submenu] ?? contieneActiva;

                return (
                    <li key={clave} className={styles.grupo}>
                        <div className={`${styles.filaGrupo} ${contieneActiva ? styles.grupoActivo : ""}`}>
                            <NavLink to={item.ruta} end className={claseEnlace} title={item.texto} onClick={alNavegar}>
                                <i className={item.icon} aria-hidden="true" />
                                <span className={styles.texto}>{item.texto}</span>
                            </NavLink>
                            <button
                                type="button"
                                className={styles.botonDesplegar}
                                aria-expanded={abierto}
                                aria-label={`${abierto ? "Ocultar" : "Mostrar"} opciones de ${item.texto}`}
                                onClick={() => setAbiertos((previos) => ({ ...previos, [item.submenu]: !abierto }))}
                            >
                                <i className={`bx bx-chevron-down ${abierto ? styles.girado : ""}`} aria-hidden="true" />
                            </button>
                        </div>

                        {abierto && (
                            <div className={styles.subMenu}>
                                {grupos.map((grupo) => (
                                    <div key={grupo.Titulo} className={styles.subGrupo}>
                                        <span className={styles.subTitulo}>{grupo.Titulo}</span>
                                        <ul>
                                            {grupo.items.map((sub) => (
                                                <li key={sub.ruta}>
                                                    <NavLink
                                                        to={sub.ruta}
                                                        className={claseSubEnlace}
                                                        title={sub.nombre}
                                                        onClick={alNavegar}
                                                    >
                                                        <i className={sub.icono} aria-hidden="true" />
                                                        <span className={styles.texto}>{sub.nombre}</span>
                                                    </NavLink>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}
                            </div>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}
