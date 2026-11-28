import { useState, useEffect } from "react";
import Select from "react-select";
import styles from "@/modulos/inventario/estilos/Inventario.module.scss";
import { normalizar } from "@/compartido/utilidades/texto";
import { estilosSelect } from "@/compartido/utilidades/estilosSelect";

/**
 * Formulario de marca (crear / editar).
 * - categorias: lista ya cargada por el padre (no se vuelve a consultar).
 * - nombreInicial / categoriaInicial: precargan datos cuando se crea desde el formulario de producto.
 * - existentes: marcas para validar duplicados (mismo nombre dentro de la misma categoría).
 */
export default function FormularioMarca({
    open,
    onClose,
    onSubmit,
    modoEdicion,
    marca,
    categorias = [],
    cargandoCategorias = false,
    nombreInicial = "",
    categoriaInicial = "",
    existentes = [],
    anidado = false,
}) {
    const [form, setForm] = useState({ nombre: "", id_categoria: "" });
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    useEffect(() => {
        setError("");
        if (marca) {
            setForm({
                nombre: marca.nombre,
                id_categoria: marca.categoria?.id_categoria || "",
            });
        } else {
            setForm({
                nombre: nombreInicial.trim(),
                id_categoria: categoriaInicial || "",
            });
        }
    }, [marca, nombreInicial, categoriaInicial]);

    const opciones = categorias.map((c) => ({
        value: c.id_categoria,
        label: c.nombre,
    }));
    const seleccionada =
        opciones.find((o) => o.value === form.id_categoria) || null;

    const handleSubmit = async () => {
        const nombre = form.nombre.trim();
        if (!nombre) return setError("El nombre es obligatorio");
        if (!form.id_categoria)
            return setError("Debes seleccionar una categoría");

        const duplicada = existentes.some(
            (m) =>
                m.id_marca !== marca?.id_marca &&
                m.categoria?.id_categoria === form.id_categoria &&
                normalizar(m.nombre) === normalizar(nombre),
        );
        if (duplicada)
            return setError(
                "Ya existe una marca con ese nombre en esta categoría",
            );

        setGuardando(true);
        try {
            await onSubmit({ ...form, nombre });
        } catch (err) {
            setError(err.message);
        } finally {
            setGuardando(false);
        }
    };

    // Solo cierra si el clic fue sobre el fondo. Los menús de react-select se renderizan en un portal,
    // pero sus eventos suben por React hasta aquí; con "contains" eso cerraba el modal.
    const handleOverlayClick = (e) => {
        if (!guardando && e.target === e.currentTarget) onClose();
    };

    if (!open) return null;

    return (
        <div
            className={`${styles.ModalOverlay} ${anidado ? styles.ModalAnidado : ""}`}
            onClick={handleOverlayClick}
        >
            <div className={styles.Modal}>
                <button
                    className={styles.CloseButton}
                    onClick={onClose}
                    disabled={guardando}
                >
                    <i className="bx bx-x"></i>
                </button>

                <h3>{modoEdicion ? "Editar Marca" : "Nueva Marca"}</h3>

                <div className={styles.ModalContent}>
                    <label>
                        Nombre de la marca
                        <input
                            type="text"
                            value={form.nombre}
                            onChange={(e) => {
                                setForm((prev) => ({
                                    ...prev,
                                    nombre: e.target.value,
                                }));
                                setError("");
                            }}
                            onKeyDown={(e) =>
                                e.key === "Enter" && handleSubmit()
                            }
                            placeholder="Ej: Coca-Cola"
                            autoFocus={!form.nombre}
                        />
                    </label>

                    <div className={styles.Campo}>
                        <span>Categoría</span>
                        <Select
                            options={opciones}
                            value={seleccionada}
                            onChange={(op) => {
                                setForm((prev) => ({
                                    ...prev,
                                    id_categoria: op ? op.value : "",
                                }));
                                setError("");
                            }}
                            isLoading={cargandoCategorias}
                            placeholder="Selecciona una categoría..."
                            noOptionsMessage={() => "Sin categorías"}
                            isClearable
                            classNamePrefix="react-select"
                            styles={estilosSelect}
                            menuPortalTarget={document.body}
                        />
                    </div>

                    {error && (
                        <p className={styles.ErrorGeneral} role="alert">
                            {error}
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
                    <button
                        className={styles.btn_primary}
                        onClick={handleSubmit}
                        disabled={guardando}
                    >
                        <i
                            className={`bx ${guardando ? "bx-loader-alt bx-spin" : modoEdicion ? "bx-check" : "bx-plus"}`}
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
