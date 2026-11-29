import stylesInicio from "@/modulos/inicio/estilos/Inicio.module.scss";
import { GrupoTarjetasTarea } from "@/modulos/inicio/componentes/GrupoTarjetasTarea";

/** Página de tarjetas a partir de un menú JSON (`menu-inventario.json`, `menu-finanzas.json`). */
export function MenuTarjetas({ titulo, menu }) {
    return (
        <main className={stylesInicio.inicioMain}>
            <h1 className={stylesInicio.pageTitle}>{titulo}</h1>
            <section className={stylesInicio.inventarioContent}>
                {menu.map((grupo) => (
                    <GrupoTarjetasTarea key={grupo.Titulo} titulo={grupo.Titulo} items={grupo.items} />
                ))}
            </section>
        </main>
    );
}
