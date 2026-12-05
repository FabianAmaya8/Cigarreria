import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { RectangleEllipsis, KeySquare } from "lucide-react";
import { NavLink } from "react-router-dom";
import { itemsNavegacion } from "@/app/menus";
import stylesInicio from "@/modulos/inicio/estilos/Inicio.module.scss";
import { GrupoTarjetasTarea } from "@/modulos/inicio/componentes/GrupoTarjetasTarea";
import ResumenInicio from "@/modulos/inicio/componentes/ResumenInicio";

export default function PaginaInicio() {
    const { isAuthenticated, user } = useSesion();

    const tareas = itemsNavegacion({ autenticado: isAuthenticated, rol: user?.rol }, "tarjetas");

    return (
        <main className={`${stylesInicio.inicioMain}`}>
            {isAuthenticated ? (
                <section className={stylesInicio.authenticatedSection}>
                    <ResumenInicio usuario={user} />
                    <h1 className={stylesInicio.pageTitle}>¿Qué deseas hacer?</h1>
                    <GrupoTarjetasTarea items={tareas} />
                </section>
            ) : (
                <InformacionSinLogin />
            )}
        </main>
    );
}

export function InformacionSinLogin() {
    return (
        <div className={stylesInicio.ItemContainer}>
            <div className={stylesInicio.GrupoIconos}>
                <RectangleEllipsis size={120} color="var(--azul-200)" />
                <KeySquare size={120} color="var(--azul-200)" />
            </div>
            <h2>¡Bienvenido a Cigarrería JJ!</h2>
            <p>Por favor, inicie sesión para acceder a las demás funciones.</p>
            <div className={stylesInicio.GrupoBotones}>
                <NavLink to="/login">
                    <i className="bx bx-user"></i>
                    Iniciar sesión
                </NavLink>
                <NavLink to="/registro">
                    <i className="bx bx-user-plus"></i>
                    Registro
                </NavLink>
            </div>
        </div>
    );
}
