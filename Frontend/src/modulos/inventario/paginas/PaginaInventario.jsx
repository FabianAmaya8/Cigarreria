import stylesInicio from "@/modulos/inicio/estilos/Inicio.module.scss";
import RutasInventario from "@/modulos/inventario/configuracion/menu-inventario.json";
import { GrupoTarjetasTarea } from "@/modulos/inicio/componentes/GrupoTarjetasTarea";

export default function PaginaInventario() {
    return (
        <main className={`${stylesInicio.inicioMain}`}>
            <h1 className={stylesInicio.pageTitle}>Gestión de Inventario</h1>
            <section className={stylesInicio.inventarioContent}>
                {RutasInventario.map((ruta, index) => (
                    <GrupoTarjetasTarea
                        key={index}
                        titulo={ruta.Titulo}
                        items={ruta.items}
                    />
                ))}
            </section>
        </main>
    );
}
