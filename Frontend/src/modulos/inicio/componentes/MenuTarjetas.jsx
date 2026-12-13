import stylesInicio from "@/modulos/inicio/estilos/Inicio.module.scss";
import { GrupoTarjetasTarea } from "@/modulos/inicio/componentes/GrupoTarjetasTarea";

/**
 * Página de tarjetas a partir de un menú JSON (`menu-inventario.json`, `menu-finanzas.json`).
 * `children` se muestra debajo de las tarjetas (p. ej. el servidor en el panel de administración).
 */
export function MenuTarjetas({ titulo, menu, children }) {
    return (
        <main className={stylesInicio.inicioMain}>
            <h1 className={stylesInicio.pageTitle}>{titulo}</h1>
            <section className={stylesInicio.inventarioContent}>
                {menu.map((grupo) => (
                    <GrupoTarjetasTarea key={grupo.Titulo} titulo={grupo.Titulo} items={grupo.items} />
                ))}
                {children}
            </section>
        </main>
    );
}
