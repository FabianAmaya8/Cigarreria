import styles from "@/layouts/estilos/Layout.module.scss";
import { Hourglass } from "ldrs/react";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { NavLink } from "react-router-dom";
import { useLayoutEffect, useRef, useState } from "react";
import useImagenPerfil from "@/modulos/perfil/hooks/useImagenPerfil";
import logo from "@/recursos/logo.png";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import ArbolNavegacion from "@/layouts/ArbolNavegacion";
import { itemsNavegacion } from "@/app/menus";
import PendientesSincronizar from "@/compartido/componentes/PendientesSincronizar";

function AvatarUsuario({ imagen, cargando }) {
    if (cargando) return <Hourglass size={80} color="var(--texto)" />;
    if (!imagen) return <i className="bx bx-user"></i>;
    return (
        <ImagenPrevia
            src={imagen}
            alt="Imagen de Perfil"
            fallback={<i className="bx bx-user"></i>}
            zoom={false}
        />
    );
}

/**
 * Encabezado. Sin sesión muestra los enlaces públicos (`navBar` en navegacion.json).
 * Con sesión, en escritorio la navegación vive en la barra lateral y aquí quedan
 * el logo, el título y el perfil; en móvil el botón de menú abre el mismo árbol.
 */
function Encabezado() {
    const { isAuthenticated, user } = useSesion();
    const [menuOpen, setMenuOpen] = useState(false);
    const { data: imagen, isLoading: loading } = useImagenPerfil(user?.id);
    const refEncabezado = useRef(null);

    // La barra lateral y el botón "volver" se ubican debajo del encabezado.
    useLayoutEffect(() => {
        const nodo = refEncabezado.current;
        if (!nodo || typeof ResizeObserver === "undefined") return undefined;
        const raiz = document.documentElement;
        const observador = new ResizeObserver(() => {
            raiz.style.setProperty("--alto-encabezado", `${Math.round(nodo.getBoundingClientRect().height)}px`);
        });
        observador.observe(nodo);
        return () => observador.disconnect();
    }, []);

    const enlacesPublicos = isAuthenticated
        ? []
        : itemsNavegacion({ autenticado: false, rol: undefined }, "encabezado");

    const cerrarMenu = () => setMenuOpen(false);

    return (
        <header className={styles.header} ref={refEncabezado}>
            <div className={styles["header-container"]}>
                {/* Logo SOLO en escritorio */}
                <NavLink to="/" className={`${styles["header-logo"]} ${styles["only-desktop"]}`}>
                    <img src={logo} alt="Logo" />
                </NavLink>

                {/* Título siempre visible */}
                <h1 className={styles["header-title"]}>Cigarrería JJ</h1>

                {/* Operaciones sin sincronizar (solo app instalada y solo si hay alguna) */}
                {isAuthenticated && <PendientesSincronizar alNavegar={cerrarMenu} />}

                {/* Nav SOLO en escritorio */}
                <nav className={`${styles["header-nav"]} ${styles["only-desktop"]}`}>
                    {enlacesPublicos.length > 0 && (
                        <ul className={styles["header-list"]}>
                            {enlacesPublicos.map((item) => (
                                <li key={item.ruta} className={styles["header-item"]}>
                                    <NavLink to={item.ruta} className={styles["header-link"]}>
                                        <i className={item.icon}></i>
                                        <span>{item.texto}</span>
                                    </NavLink>
                                </li>
                            ))}
                        </ul>
                    )}

                    {isAuthenticated ? (
                        <NavLink
                            to="/perfil"
                            className={`${styles["header-user"]} ${styles["only-desktop"]}`}
                            title="Mi perfil"
                        >
                            <AvatarUsuario imagen={imagen} cargando={loading} />
                        </NavLink>
                    ) : null}
                </nav>

                {/* Botón Hamburguesa SOLO en móvil */}
                <button
                    type="button"
                    className={`${styles["header-burger"]} ${styles["only-mobile"]}`}
                    onClick={() => setMenuOpen(!menuOpen)}
                    aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
                    aria-expanded={menuOpen}
                >
                    <i className={menuOpen ? "bx bx-x" : "bx bx-menu"}></i>
                </button>
            </div>

            {/* Menú móvil con logo + opciones */}
            <nav className={`${styles["header-overlay"]} ${menuOpen ? styles["is-open"] : ""}`}>
                <div className={`${styles["overlay-content"]} ${isAuthenticated ? styles["overlay-arbol"] : ""}`}>
                    <NavLink to="/" className={styles["overlay-logo"]} onClick={cerrarMenu}>
                        <img src={logo} alt="Logo" />
                    </NavLink>

                    {isAuthenticated ? (
                        <>
                            <NavLink
                                to="/perfil"
                                className={`${styles["header-user"]} ${styles["overlay-logo"]}`}
                                onClick={cerrarMenu}
                            >
                                <AvatarUsuario imagen={imagen} cargando={loading} />
                            </NavLink>
                            <ArbolNavegacion alNavegar={cerrarMenu} />
                        </>
                    ) : (
                        <ul className={styles["header-list"]}>
                            {enlacesPublicos.map((item) => (
                                <li key={item.ruta} className={styles["header-item"]}>
                                    <NavLink to={item.ruta} className={styles["header-link"]} onClick={cerrarMenu}>
                                        <i className={item.icon}></i>
                                        <span>{item.texto}</span>
                                    </NavLink>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </nav>
        </header>
    );
}

export default Encabezado;
