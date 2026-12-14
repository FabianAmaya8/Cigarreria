import { useState } from "react";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import CampoCodigoBarras from "@/compartido/componentes/CampoCodigoBarras";
import { normalizar } from "@/compartido/utilidades/texto";
import { nombreUnidadBase, presentacionesOrdenadas } from "@/compartido/utilidades/presentaciones";
import styles from "@/modulos/inventario/estilos/Gestion.module.scss";

const VACIA = {
    nombre: "",
    cantidad_base: "",
    precio_venta: "",
    codigo_barras: "",
    permite_venta: true,
    permite_compra: true,
    activo: true,
    id_presentacion_destino: "",
    apertura_automatica: false,
    descomponer_al_recibir: false,
    permite_armar_con_sueltas: false,
};

function desdePresentacion(presentacion) {
    if (!presentacion) return VACIA;
    return {
        nombre: presentacion.nombre ?? "",
        cantidad_base: String(presentacion.cantidad_base ?? ""),
        precio_venta: String(presentacion.precio_venta ?? ""),
        codigo_barras: presentacion.codigo_barras ?? "",
        permite_venta: presentacion.permite_venta !== false,
        permite_compra: presentacion.permite_compra !== false,
        activo: presentacion.activo !== false,
        id_presentacion_destino: presentacion.id_presentacion_destino ? String(presentacion.id_presentacion_destino) : "",
        apertura_automatica: Boolean(presentacion.apertura_automatica),
        descomponer_al_recibir: Boolean(presentacion.descomponer_al_recibir),
        permite_armar_con_sueltas: Boolean(presentacion.permite_armar_con_sueltas),
    };
}

function Interruptor({ nombre, valor, alCambiar, titulo, ayuda, deshabilitado = false }) {
    return (
        <label className={ui.interruptor}>
            <input type="checkbox" name={nombre} checked={valor} onChange={alCambiar} disabled={deshabilitado} />
            <span className={ui.pista} />
            <span className={ui.textoInterruptor}>
                {titulo}
                {ayuda && <span className={ui.ayuda}>{ayuda}</span>}
            </span>
        </label>
    );
}

/**
 * Crear o editar una presentación (REGLAS.md §5). Las validaciones replican las del backend:
 * el destino es del mismo producto, equivale a menos unidades y la divide exactamente;
 * la apertura automática y la descomposición exigen destino. La unidad base no cambia
 * su equivalencia ni tiene destino; tampoco una presentación con unidades selladas.
 */
export default function FormularioPresentacion({ producto, presentacion, alGuardar, alCerrar }) {
    const esBase = Boolean(presentacion?.es_unidad_base);
    const [form, setForm] = useState(() => desdePresentacion(presentacion));
    const [imagen, setImagen] = useState(null);
    const [vistaPrevia, setVistaPrevia] = useState(presentacion?.imagen || "");
    const [errores, setErrores] = useState({});
    const [errorGeneral, setErrorGeneral] = useState("");
    const [guardando, setGuardando] = useState(false);

    const unidad = nombreUnidadBase(producto);
    const selladas = presentacion && !esBase ? Number(presentacion.total_presentacion || 0) : 0;
    const equivalenciaBloqueada = esBase || selladas > 0;
    const cantidad = Number(form.cantidad_base);

    // Destinos válidos: presentaciones menores que dividen exactamente la equivalencia.
    const destinos = presentacionesOrdenadas(producto).filter(
        (p) =>
            p.id_presentacion !== presentacion?.id_presentacion &&
            cantidad > 0 &&
            p.cantidad_base < cantidad &&
            cantidad % p.cantidad_base === 0,
    );

    const cambiar = (evento) => {
        const { name, value, type, checked } = evento.target;
        setForm((previo) => {
            const nuevo = { ...previo, [name]: type === "checkbox" ? checked : value };
            // Sin destino no hay apertura automática ni descomposición.
            if (name === "id_presentacion_destino" && !value) {
                nuevo.apertura_automatica = false;
                nuevo.descomponer_al_recibir = false;
            }
            return nuevo;
        });
        setErrores((previo) => ({ ...previo, [name]: "" }));
    };

    const elegirImagen = (evento) => {
        const archivo = evento.target.files?.[0];
        if (!archivo) return;
        setImagen(archivo);
        const lector = new FileReader();
        lector.onloadend = () => setVistaPrevia(lector.result);
        lector.readAsDataURL(archivo);
    };

    const validar = () => {
        const nuevos = {};
        const nombre = form.nombre.trim();
        if (!nombre) nuevos.nombre = "El nombre es obligatorio";
        const repetido = (producto.presentaciones || []).some(
            (p) => p.id_presentacion !== presentacion?.id_presentacion && normalizar(p.nombre) === normalizar(nombre),
        );
        if (nombre && repetido) nuevos.nombre = "Ya existe una presentación con ese nombre";

        if (!esBase && !(Number.isInteger(cantidad) && cantidad >= 2)) {
            nuevos.cantidad_base = `Indica cuántas ${unidad} contiene (2 o más)`;
        }
        if (form.permite_venta && !(Number(form.precio_venta) > 0)) nuevos.precio_venta = "Ingresa el precio de venta";
        if (!form.permite_venta && form.precio_venta !== "" && Number(form.precio_venta) < 0) {
            nuevos.precio_venta = "El precio no puede ser negativo";
        }
        if (!esBase) {
            const destinoValido = !form.id_presentacion_destino || destinos.some((p) => String(p.id_presentacion) === form.id_presentacion_destino);
            if (!destinoValido) nuevos.id_presentacion_destino = "El destino debe ser menor y dividir exactamente la equivalencia";
            if ((form.apertura_automatica || form.descomponer_al_recibir) && !form.id_presentacion_destino) {
                nuevos.id_presentacion_destino = "Elige en qué se convierte al abrirse";
            }
        }
        setErrores(nuevos);
        return Object.keys(nuevos).length === 0;
    };

    const enviar = async (evento) => {
        evento.preventDefault();
        setErrorGeneral("");
        if (!validar()) return;

        const datos = {
            nombre: form.nombre.trim(),
            precio_venta: form.precio_venta === "" ? 0 : Number(form.precio_venta),
            codigo_barras: form.codigo_barras.trim(),
            permite_venta: form.permite_venta,
            permite_compra: form.permite_compra,
            imagen,
        };
        if (!esBase) {
            Object.assign(datos, {
                activo: form.activo,
                apertura_automatica: form.apertura_automatica,
                descomponer_al_recibir: form.descomponer_al_recibir,
                permite_armar_con_sueltas: form.permite_armar_con_sueltas,
                // Al editar, 0 quita el destino.
                id_presentacion_destino: form.id_presentacion_destino ? Number(form.id_presentacion_destino) : presentacion ? 0 : undefined,
            });
            if (!equivalenciaBloqueada) datos.cantidad_base = cantidad;
        }

        setGuardando(true);
        try {
            await alGuardar(datos, presentacion?.id_presentacion);
        } catch (error) {
            setErrorGeneral(error?.message || "No se pudo guardar la presentación.");
        } finally {
            setGuardando(false);
        }
    };

    const titulo = presentacion ? `Editar ${presentacion.nombre}` : "Nueva presentación";

    return (
        <Modal
            titulo={titulo}
            subtitulo={producto.nombre}
            alCerrar={alCerrar}
            bloqueado={guardando}
            ancho="grande"
            pie={
                <>
                    <button type="button" className={ui.boton} onClick={alCerrar} disabled={guardando}>
                        Cancelar
                    </button>
                    <button type="submit" form="formularioPresentacion" className={`${ui.boton} ${ui.primario}`} disabled={guardando}>
                        <i className={`bx ${guardando ? "bx-loader-alt bx-spin" : "bx-check"}`} aria-hidden="true" />
                        {guardando ? "Guardando..." : "Guardar"}
                    </button>
                </>
            }
        >
            <form id="formularioPresentacion" className={ui.formulario} onSubmit={enviar} noValidate>
                {esBase && (
                    <p className={ui.aviso}>
                        Esta es la <b>unidad base</b>: la unidad mínima en la que se cuenta el stock. Su nombre es la unidad de
                        medida del producto y siempre equivale a 1.
                    </p>
                )}

                <div className={ui.fila}>
                    <label className={ui.campo}>
                        Nombre
                        <input name="nombre" value={form.nombre} onChange={cambiar} placeholder={esBase ? "Ej: Lata" : "Ej: Six pack"} autoFocus />
                        {errores.nombre && <span className={ui.error}>{errores.nombre}</span>}
                    </label>

                    {!esBase && (
                        <label className={ui.campo}>
                            Equivale a ({unidad})
                            <input
                                name="cantidad_base"
                                type="number"
                                min="2"
                                step="1"
                                value={form.cantidad_base}
                                onChange={cambiar}
                                disabled={equivalenciaBloqueada}
                                placeholder="Ej: 6"
                            />
                            {selladas > 0 && (
                                <span className={ui.ayuda}>No se puede cambiar: hay {selladas} selladas en inventario.</span>
                            )}
                            {errores.cantidad_base && <span className={ui.error}>{errores.cantidad_base}</span>}
                        </label>
                    )}

                    <label className={ui.campo}>
                        Precio de venta
                        <input
                            name="precio_venta"
                            type="number"
                            min="0"
                            step="any"
                            value={form.precio_venta}
                            onChange={cambiar}
                            disabled={!form.permite_venta}
                            placeholder="0"
                        />
                        {errores.precio_venta && <span className={ui.error}>{errores.precio_venta}</span>}
                    </label>

                    <label className={ui.campo}>
                        Código de barras (opcional)
                        <CampoCodigoBarras name="codigo_barras" value={form.codigo_barras} onChange={cambiar} placeholder="Ej: 7702004001234" />
                    </label>
                </div>

                <div className={ui.fila}>
                    <Interruptor
                        nombre="permite_venta"
                        valor={form.permite_venta}
                        alCambiar={cambiar}
                        titulo="Se vende"
                        ayuda="Aparece en el POS y en el catálogo de clientes."
                    />
                    <Interruptor
                        nombre="permite_compra"
                        valor={form.permite_compra}
                        alCambiar={cambiar}
                        titulo="Se compra a proveedores"
                        ayuda="Aparece al crear órdenes de compra."
                    />
                    {!esBase && (
                        <Interruptor nombre="activo" valor={form.activo} alCambiar={cambiar} titulo="Activa" ayuda="Las inactivas no se venden ni se compran." />
                    )}
                </div>

                {!esBase && (
                    <fieldset className={`${ui.tarjeta} ${ui.formulario}`} style={{ padding: "var(--space-md)" }}>
                        <legend className={ui.ayuda}>Reglas de la presentación</legend>

                        <label className={ui.campo}>
                            Al abrirse se convierte en
                            <select name="id_presentacion_destino" value={form.id_presentacion_destino} onChange={cambiar}>
                                <option value="">Sin destino definido</option>
                                {destinos.map((p) => (
                                    <option key={p.id_presentacion} value={p.id_presentacion}>
                                        {p.nombre}
                                        {p.es_unidad_base ? " (unidad base)" : ""} · {cantidad / p.cantidad_base} por{" "}
                                        {form.nombre.trim() || "presentación"}
                                    </option>
                                ))}
                            </select>
                            <span className={ui.ayuda}>
                                Sin destino, al abrirla a mano queda en {unidad} sueltas. La apertura automática y la descomposición
                                necesitan un destino (puede ser la unidad base).
                            </span>
                            {errores.id_presentacion_destino && <span className={ui.error}>{errores.id_presentacion_destino}</span>}
                        </label>

                        <div className={ui.fila}>
                            <Interruptor
                                nombre="apertura_automatica"
                                valor={form.apertura_automatica}
                                alCambiar={cambiar}
                                deshabilitado={!form.id_presentacion_destino}
                                titulo="Se abre sola al vender"
                                ayuda="Si faltan unidades sueltas, se abre automáticamente (p. ej. el medio de cigarrillos)."
                            />
                            <Interruptor
                                nombre="descomponer_al_recibir"
                                valor={form.descomponer_al_recibir}
                                alCambiar={cambiar}
                                deshabilitado={!form.id_presentacion_destino}
                                titulo="Al recibir una compra entra como su destino"
                                ayuda="P. ej. la paca se recibe como six packs."
                            />
                            <Interruptor
                                nombre="permite_armar_con_sueltas"
                                valor={form.permite_armar_con_sueltas}
                                alCambiar={cambiar}
                                titulo={`Se puede vender armándola con ${unidad} sueltas`}
                                ayuda="Si no hay selladas, se arma con unidades sueltas."
                            />
                        </div>
                    </fieldset>
                )}

                <div className={styles.cabecera}>
                    <button
                        type="button"
                        className={`${styles.imagen} ${styles.imagenGrande}`}
                        onClick={() => document.getElementById("imagenPresentacion").click()}
                        title="Cambiar imagen"
                    >
                        <ImagenPrevia src={vistaPrevia} alt="Vista previa" zoom={false} fallback={<i className="bx bx-camera" />} />
                    </button>
                    <span className={ui.ayuda}>Toca la imagen para elegir una foto (opcional).</span>
                    <input id="imagenPresentacion" type="file" accept="image/*" capture="environment" onChange={elegirImagen} hidden />
                </div>

                {!presentacion && (
                    <details className={ui.ayuda}>
                        <summary>Ejemplos del negocio</summary>
                        <p>
                            <b>Cerveza:</b> Lata (unidad base) · Six pack = 6 latas · Paca = 24 latas, se convierte en Six pack,
                            “al recibir entra como su destino” y no se vende.
                        </p>
                        <p>
                            <b>Cigarrillos:</b> Cigarrillo (unidad base) · Medio = 10, “se abre sola al vender” · Paquete = 20, se
                            convierte en Medio.
                        </p>
                    </details>
                )}

                {errorGeneral && (
                    <p className={ui.errorGeneral} role="alert">
                        {errorGeneral}
                    </p>
                )}
            </form>
        </Modal>
    );
}
