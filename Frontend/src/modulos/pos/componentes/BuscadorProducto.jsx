import Select from "react-select";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import { estilosSelect } from "@/compartido/utilidades/estilosSelect";
import { formatMoney } from "@/compartido/utilidades/formato";
import { normalizar } from "@/compartido/utilidades/texto";

/**
 * Lista de presentaciones vendibles (decisión A10): agrega por id_presentacion,
 * así se venden también las presentaciones sin código de barras.
 * Se puede buscar por nombre o por código.
 */
export default function BuscadorProducto({ agregarProducto, almacen, productos, isLoading, isError }) {
    if (isLoading) return <Cargando />;
    if (isError) return <MensajeError msg="Error al cargar productos" />;

    const opciones = productos.map((p) => ({
        value: p.id_presentacion,
        label: `${p.nombre} — ${formatMoney(p.precio_venta)}${p.codigo_barras ? "" : " · sin código"}`,
        producto: p,
    }));

    const filtrar = (opcion, texto) => {
        const termino = normalizar(texto);
        if (!termino) return true;
        const { producto } = opcion.data;
        return normalizar(opcion.label).includes(termino) || String(producto.codigo_barras || "").includes(texto.trim());
    };

    return (
        <Select
            options={opciones}
            value={null}
            onChange={(opcion) => opcion && agregarProducto({ id_presentacion: opcion.value }, 1, almacen)}
            filterOption={filtrar}
            placeholder="Buscar producto o presentación..."
            noOptionsMessage={() => "Sin resultados"}
            classNamePrefix="react-select"
            styles={estilosSelect}
            menuPortalTarget={document.body}
        />
    );
}
