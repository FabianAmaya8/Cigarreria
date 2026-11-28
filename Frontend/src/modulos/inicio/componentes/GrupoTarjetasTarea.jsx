import stylesInicio from "@/modulos/inicio/estilos/Inicio.module.scss";
import { TarjetaTarea } from "@/modulos/inicio/componentes/TarjetaTarea";

export function GrupoTarjetasTarea({ titulo, items }) {
    return (
        <section className={stylesInicio.tareasSection}>
            {titulo && <h2 className={stylesInicio.sectionTitle}>{titulo}</h2>}
            <div className={stylesInicio.tareasGrid}>
                {items.map((item, index) => (
                    <TarjetaTarea
                        key={index}
                        icon={item.icono || item.icon}
                        nombre={item.nombre || item.texto}
                        descripcion={item.descripcion}
                        ruta={item.ruta}
                    />
                ))}
            </div>
        </section>
    );
}