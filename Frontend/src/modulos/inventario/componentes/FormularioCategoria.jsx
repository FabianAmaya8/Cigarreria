import { useState, useEffect } from "react";
import styles from "@/modulos/inventario/estilos/Inventario.module.scss";
import { normalizar } from "@/compartido/utilidades/texto";

/**
 * Formulario de categoría (crear / editar).
 * - onSubmit(datos) debe devolver una promesa; si lanza error se muestra aquí y el modal sigue abierto.
 * - nombreInicial: texto escrito en el selector del producto.
 * - existentes: lista de categorías para validar duplicados.
 * - anidado: se abre encima de otro modal (formulario de producto).
 */
export default function FormularioCategoria({
    open,
    onClose,
    onSubmit,
    modoEdicion,
    categoria,
    nombreInicial = "",
    existentes = [],
    anidado = false,
}) {
    const [form, setForm] = useState({ nombre: "", descripcion: "" });
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    useEffect(() => {
        setError("");
        if (categoria) {
            setForm({
                nombre: categoria.nombre,
                descripcion: categoria.descripcion || "",
            });
        } else {
            setForm({ nombre: nombreInicial.trim(), descripcion: "" });
        }
    }, [categoria, nombreInicial]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm((prev) => ({ ...prev, [name]: value }));
        setError("");
    };

    const handleSubmit = async () => {
        const nombre = form.nombre.trim();
        if (!nombre) return setError("El nombre es obligatorio");

        const duplicada = existentes.some(
            (c) =>
                c.id_categoria !== categoria?.id_categoria &&
                normalizar(c.nombre) === normalizar(nombre),
        );
        if (duplicada)
            return setError("Ya existe una categoría con ese nombre");

        setGuardando(true);
        try {
            await onSubmit({
                ...form,
                nombre,
                descripcion: form.descripcion.trim(),
            });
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

                <h3>{modoEdicion ? "Editar Categoría" : "Nueva Categoría"}</h3>

                <div className={styles.ModalContent}>
                    <label>
                        Nombre de la categoría
                        <input
                            type="text"
                            name="nombre"
                            value={form.nombre}
                            onChange={handleChange}
                            onKeyDown={(e) =>
                                e.key === "Enter" && handleSubmit()
                            }
                            placeholder="Ej: Bebidas"
                            autoFocus
                        />
                    </label>

                    <label>
                        Descripción (opcional)
                        <textarea
                            name="descripcion"
                            value={form.descripcion}
                            onChange={handleChange}
                            placeholder="Describe esta categoría..."
                            rows="3"
                        />
                    </label>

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
