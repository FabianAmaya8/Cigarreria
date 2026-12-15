import { useState, useEffect, useRef } from "react";
import Select from "react-select";
import useCategorias from "@/modulos/inventario/hooks/useCategorias";
import styles from "@/modulos/inventario/estilos/Inventario.module.scss";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import CampoCodigoBarras from "@/compartido/componentes/CampoCodigoBarras";
import { normalizar } from "@/compartido/utilidades/texto";
import { estilosSelect } from "@/compartido/utilidades/estilosSelect";
import { codigosProducto, presentacionBase } from "@/compartido/utilidades/presentaciones";

const FORM_VACIO = {
    codigo_barras: "",
    nombre: "",
    descripcion: "",
    precio_venta: "",
    stock_minimo: "",
    unidad_medida: "",
    activo: true,
    permite_venta: true,
    imagen: null,
};

/**
 * Formulario de producto.
 * - marcaFija: marca ya elegida (viene del recorrido categoría → marca). Si existe, no se pide marca.
 * - Sin marcaFija (edición desde el CRUD) se muestra un selector de marcas.
 * - onSubmit(payload, continuar) devuelve una promesa; los errores se muestran dentro del formulario.
 * - permitirOtro: agrega «Guardar y crear otro» (conserva el modal abierto y lo limpia).
 * - existentes: productos actuales, para validar código de barras duplicado.
 * - soloDatosProducto: edición desde el panel del producto; la unidad base (nombre,
 *   código, precio, imagen y si se vende suelta) se edita en su tarjeta de presentación.
 *
 * La unidad base es la unidad mínima del stock (decisiones A9 y P2): su nombre es la
 * unidad de medida del producto, el código es opcional y puede no venderse suelta.
 */
export default function FormularioProducto({
    open,
    onClose,
    onSubmit,
    modoEdicion,
    producto,
    marcaFija = null,
    permitirOtro = false,
    existentes = [],
    soloDatosProducto = false,
}) {
    const { marcas, isLoadingMarcas } = useCategorias();

    const [form, setForm] = useState(FORM_VACIO);
    const [marcaId, setMarcaId] = useState("");
    const [preview, setPreview] = useState("");
    const [errores, setErrores] = useState({});
    const [errorGeneral, setErrorGeneral] = useState("");
    const [guardando, setGuardando] = useState(false);

    // Inicializa SOLO cuando cambia el producto (antes se reiniciaba al refrescar las marcas y borraba lo escrito).
    // Se compara por id y no por objeto: en el detalle el producto llega de una consulta que se
    // actualiza sola cuando otro dispositivo vende o cambia algo (PLAN_OFFLINE.md, A4), y eso no
    // debe borrar lo que se está escribiendo. El formulario se monta al abrirse, así que cada
    // apertura se inicializa con los datos de ese momento.
    const idInicializado = useRef(undefined);
    useEffect(() => {
        const id = producto?.id_producto ?? null;
        if (idInicializado.current === id) return;
        idInicializado.current = id;
        setErrores({});
        setErrorGeneral("");
        if (producto) {
            const base = presentacionBase(producto);
            setForm({
                codigo_barras: base?.codigo_barras ?? "",
                nombre: producto.nombre ?? "",
                descripcion: producto.descripcion ?? "",
                precio_venta: base?.precio_venta ?? "",
                stock_minimo: producto.stock_minimo ?? "",
                unidad_medida: base?.nombre ?? producto.unidad_medida ?? "",
                activo: producto.activo ?? true,
                permite_venta: base?.permite_venta ?? true,
                imagen: null,
            });
            setPreview(base?.imagen || "");
            setMarcaId(producto.id_marca ?? producto.marca?.id_marca ?? "");
        } else {
            setForm(FORM_VACIO);
            setPreview("");
            setMarcaId("");
        }
    }, [producto]);

    const opcionesMarcas = marcas.map((m) => ({
        value: m.id_marca,
        label: m.categoria?.nombre
            ? `${m.nombre} · ${m.categoria.nombre}`
            : m.nombre,
    }));
    const marcaActual = opcionesMarcas.find((o) => o.value === marcaId) || null;

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setForm((prev) => ({
            ...prev,
            [name]: type === "checkbox" ? checked : value,
        }));
        setErrores((prev) => ({ ...prev, [name]: "" }));
    };

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setForm((prev) => ({ ...prev, imagen: file }));
        const reader = new FileReader();
        reader.onloadend = () => setPreview(reader.result);
        reader.readAsDataURL(file);
    };

    const validar = () => {
        const nuevos = {};
        if (!form.nombre.trim()) nuevos.nombre = "El nombre es obligatorio";
        if (!marcaFija && !marcaId) nuevos.id_marca = "Selecciona una marca";
        if (!soloDatosProducto) {
            if (!String(form.unidad_medida).trim())
                nuevos.unidad_medida = "Escribe el nombre de la unidad base (ej. Lata, Cigarrillo)";
            // El precio solo es obligatorio si la unidad base se vende suelta.
            if (form.permite_venta && !(Number(form.precio_venta) > 0))
                nuevos.precio_venta = "Ingresa el precio de venta de la unidad";
            if (!form.permite_venta && form.precio_venta !== "" && Number(form.precio_venta) < 0)
                nuevos.precio_venta = "El precio no puede ser negativo";
        }
        if (form.stock_minimo !== "" && Number(form.stock_minimo) < 0)
            nuevos.stock_minimo = "No puede ser negativo";

        const codigo = soloDatosProducto ? "" : String(form.codigo_barras).trim();
        if (codigo) {
            // El código no puede repetirse en ninguna presentación de otro producto.
            const repetido = existentes.some(
                (p) =>
                    p.id_producto !== producto?.id_producto &&
                    codigosProducto(p).some((c) => normalizar(c) === normalizar(codigo)),
            );
            if (repetido)
                nuevos.codigo_barras = "Ya existe un producto con este código";
        }
        setErrores(nuevos);
        return Object.keys(nuevos).length === 0;
    };

    const guardar = async (continuar = false) => {
        setErrorGeneral("");
        if (!validar()) return;

        setGuardando(true);
        try {
            const datosProducto = {
                nombre: form.nombre.trim(),
                descripcion: form.descripcion,
                stock_minimo: form.stock_minimo === "" ? 0 : Number(form.stock_minimo),
                activo: form.activo,
                id_marca: marcaFija?.id_marca ?? marcaId,
            };
            const datosBase = soloDatosProducto
                ? {}
                : {
                      unidad_medida: String(form.unidad_medida).trim(),
                      codigo_barras: String(form.codigo_barras).trim(),
                      permite_venta: form.permite_venta,
                      precio_venta: form.precio_venta === "" ? undefined : Number(form.precio_venta),
                      imagen: form.imagen,
                  };
            await onSubmit({ ...datosProducto, ...datosBase }, continuar);
            if (continuar) {
                setForm(FORM_VACIO);
                setPreview("");
                setErrores({});
            }
        } catch (err) {
            setErrorGeneral(err.message);
        } finally {
            setGuardando(false);
        }
    };

    // Solo cierra si el clic fue sobre el fondo (los menús en portal no deben cerrarlo)
    const handleOverlayClick = (e) => {
        if (!guardando && e.target === e.currentTarget) onClose();
    };

    if (!open) return null;

    return (
        <div className={styles.ModalOverlay} onClick={handleOverlayClick}>
            <div className={`${styles.Modal} ${styles.ProductoModal}`}>
                <button
                    className={styles.CloseButton}
                    onClick={onClose}
                    disabled={guardando}
                >
                    <i className="bx bx-x"></i>
                </button>

                <h3>{modoEdicion ? "Editar Producto" : "Nuevo Producto"}</h3>

                {marcaFija && (
                    <p className={styles.MarcaFija}>
                        <i className="bx bx-label"></i>
                        {marcaFija.categoria?.nombre} ›{" "}
                        <b>{marcaFija.nombre}</b>
                    </p>
                )}

                <div
                    className={`${styles.ModalContent} ${styles.ScrollableContent}`}
                >
                    <div className={styles.FilaInputs}>
                        <label>
                            Nombre
                            <input
                                type="text"
                                name="nombre"
                                value={form.nombre}
                                onChange={handleChange}
                                placeholder="Nombre del producto"
                                autoFocus={!modoEdicion}
                            />
                            {errores.nombre && (
                                <span className={styles.ErrorCampo}>
                                    {errores.nombre}
                                </span>
                            )}
                        </label>

                        {!soloDatosProducto && (
                        <label>
                            Código de barras (opcional)
                            <CampoCodigoBarras
                                name="codigo_barras"
                                value={form.codigo_barras}
                                onChange={handleChange}
                                placeholder="Ej: 770200100001"
                            />
                            {errores.codigo_barras && (
                                <span className={styles.ErrorCampo}>
                                    {errores.codigo_barras}
                                </span>
                            )}
                        </label>
                        )}
                    </div>

                    {!marcaFija && (
                        <div className={styles.Campo}>
                            <span>Marca</span>
                            <Select
                                options={opcionesMarcas}
                                value={marcaActual}
                                onChange={(op) => {
                                    setMarcaId(op ? op.value : "");
                                    setErrores((prev) => ({
                                        ...prev,
                                        id_marca: "",
                                    }));
                                }}
                                isLoading={isLoadingMarcas}
                                placeholder="Buscar marca..."
                                noOptionsMessage={() => "Sin resultados"}
                                isClearable
                                classNamePrefix="react-select"
                                styles={estilosSelect}
                                menuPortalTarget={document.body}
                            />
                            {errores.id_marca && (
                                <span className={styles.ErrorCampo}>
                                    {errores.id_marca}
                                </span>
                            )}
                        </div>
                    )}

                    <div className={styles.FilaTres}>
                        {!soloDatosProducto && (
                        <label>
                            Nombre de la unidad base
                            <input
                                type="text"
                                name="unidad_medida"
                                value={form.unidad_medida}
                                onChange={handleChange}
                                placeholder="Ej: Lata, Cigarrillo, Unidad"
                            />
                            {errores.unidad_medida && (
                                <span className={styles.ErrorCampo}>
                                    {errores.unidad_medida}
                                </span>
                            )}
                        </label>
                        )}

                        {!soloDatosProducto && (
                        <label>
                            Precio de la unidad{form.permite_venta ? "" : " (no se vende)"}
                            <input
                                type="number"
                                name="precio_venta"
                                value={form.precio_venta}
                                onChange={handleChange}
                                placeholder="0"
                                step="any"
                                min="0"
                                disabled={!form.permite_venta}
                            />
                            {errores.precio_venta && (
                                <span className={styles.ErrorCampo}>
                                    {errores.precio_venta}
                                </span>
                            )}
                        </label>
                        )}

                        <label>
                            Stock mínimo
                            <input
                                type="number"
                                name="stock_minimo"
                                value={form.stock_minimo}
                                onChange={handleChange}
                                placeholder="0"
                                min="0"
                            />
                            {errores.stock_minimo && (
                                <span className={styles.ErrorCampo}>
                                    {errores.stock_minimo}
                                </span>
                            )}
                        </label>

                    </div>

                    {!soloDatosProducto && (
                        <label className={styles.SwitchLabel}>
                            <input
                                type="checkbox"
                                name="permite_venta"
                                checked={form.permite_venta}
                                onChange={handleChange}
                            />
                            <span className={styles.Switch}></span>
                            <span className={styles.SwitchText}>
                                {form.permite_venta
                                    ? "La unidad base se vende suelta"
                                    : "La unidad base no se vende suelta (p. ej. cerveza que solo se vende en six pack)"}
                            </span>
                        </label>
                    )}

                    <label>
                        Descripción (opcional)
                        <textarea
                            name="descripcion"
                            value={form.descripcion}
                            onChange={handleChange}
                            placeholder="Describe el producto..."
                            rows="2"
                        />
                    </label>

                    {!soloDatosProducto && (
                    <div className={styles.ImagenContainer}>
                        <span className={styles.Campo}>
                            Imagen de la unidad base
                        </span>
                        <div
                            className={styles.ImagenPreview}
                            onClick={() =>
                                document.getElementById("imgProduc").click()
                            }
                        >
                            <ImagenPrevia
                                src={preview}
                                alt="Vista previa"
                                zoom={false}
                            />
                        </div>
                        <input
                            id="imgProduc"
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={handleFileChange}
                            style={{ display: "none" }}
                        />
                    </div>
                    )}

                    <label className={styles.SwitchLabel}>
                        <input
                            type="checkbox"
                            name="activo"
                            checked={form.activo}
                            onChange={handleChange}
                        />
                        <span className={styles.Switch}></span>
                        <span className={styles.SwitchText}>
                            Producto {form.activo ? "Activo" : "Desactivado"}
                        </span>
                    </label>

                    {errorGeneral && (
                        <p className={styles.ErrorGeneral} role="alert">
                            {errorGeneral}
                        </p>
                    )}
                </div>

                <div className={styles.ModalActions}>
                    <button
                        className={styles.btn_secondary}
                        onClick={onClose}
                        disabled={guardando}
                    >
                        Cancelar
                    </button>
                    {permitirOtro && (
                        <button
                            className={styles.btn_secondary}
                            onClick={() => guardar(true)}
                            disabled={guardando}
                        >
                            Guardar y <span className={styles.SoloAncho}>crear</span> otro
                        </button>
                    )}
                    <button
                        className={styles.btn_primary}
                        onClick={() => guardar(false)}
                        disabled={guardando}
                    >
                        <i
                            className={`bx ${
                                guardando
                                    ? "bx-loader-alt bx-spin"
                                    : modoEdicion
                                      ? "bx-check"
                                      : "bx-plus"
                            }`}
                        ></i>
                        {guardando
                            ? "Guardando..."
                            : modoEdicion
                              ? "Actualizar"
                              : "Guardar"}
                    </button>
                </div>
            </div>
        </div>
    );
}
