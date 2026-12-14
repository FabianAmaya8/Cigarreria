import { useEffect, useState } from "react";
import { LuX } from "react-icons/lu";
import styles from "@/modulos/proveedores/estilos/Proveedores.module.scss";
import useConexion from "@/compartido/hooks/useConexion";
import { colaDisponible, esIdLocal } from "@/compartido/servicios/colaOperaciones";

const emptyForm = {
    nombre: "",
    nit: "",
    telefono: "",
    correo: "",
    direccion: "",
    ciudad: "",
    pais: "",
    observaciones: "",
    activo: true,
    id_caja_tercero: "",
};

export default function ModalProveedor({
    open,
    onClose,
    onSubmit,
    isSubmitting,
    initialData,
}) {
    const [form, setForm] = useState(emptyForm);
    const [error, setError] = useState("");
    // Sin conexión (app instalada) se guarda en la cola; los terceros solo con conexión (PLAN_OFFLINE.md, B3).
    const { conectado } = useConexion();
    const enCola = colaDisponible() && (!conectado || esIdLocal(initialData?.id_proveedor));

    useEffect(() => {
        if (!open) return;
        setForm({
            nombre: initialData?.nombre || "",
            nit: initialData?.nit || "",
            telefono: initialData?.telefono || "",
            correo: initialData?.correo || "",
            direccion: initialData?.direccion || "",
            ciudad: initialData?.ciudad || "",
            pais: initialData?.pais || "",
            observaciones: initialData?.observaciones || "",
            activo: initialData?.activo ?? true,
            id_caja_tercero: initialData?.id_caja_tercero ? String(initialData.id_caja_tercero) : "",
        });
        setError("");
    }, [open, initialData]);

    function updateField(field, value) {
        setForm((current) => ({ ...current, [field]: value }));
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (!form.nombre.trim()) {
            setError("El nombre del proveedor es obligatorio.");
            return;
        }

        try {
            await onSubmit({
                nombre: form.nombre.trim(),
                nit: form.nit.trim() || null,
                telefono: form.telefono.trim() || null,
                correo: form.correo.trim() || null,
                direccion: form.direccion.trim() || null,
                ciudad: form.ciudad.trim() || null,
                pais: form.pais.trim() || null,
                observaciones: form.observaciones.trim() || null,
                activo: form.activo,
                id_caja_tercero: form.id_caja_tercero ? Number(form.id_caja_tercero) : null,
            });
            onClose();
        } catch (submissionError) {
            setError(
                submissionError?.message || "No se pudo guardar el proveedor.",
            );
        }
    }

    if (!open) return null;

    return (
        <div className={styles.modalBackdrop} onClick={onClose}>
            <div
                className={`${styles.modal} ${styles.modalNarrow}`}
                onClick={(event) => event.stopPropagation()}
            >
                <header className={styles.modalHeader}>
                    <div>
                        <span className={styles.kicker}>
                            {initialData?.id_proveedor
                                ? "Editar proveedor"
                                : "Nuevo proveedor"}
                        </span>
                        <h3 className={styles.modalTitle}>
                            {initialData?.id_proveedor
                                ? initialData.nombre || "Proveedor"
                                : "Crear proveedor"}
                        </h3>
                        <p className={styles.modalSub}>
                            Registra la información básica para compras y
                            seguimiento.
                        </p>
                    </div>
                    <button
                        type="button"
                        className={styles.button}
                        onClick={onClose}
                        aria-label="Cerrar modal"
                    >
                        <LuX size={18} />
                    </button>
                </header>

                <form className={styles.modalBody} onSubmit={handleSubmit}>
                    <div className={styles.formGrid}>
                        <label className={styles.field + " " + styles.full}>
                            <span className={styles.fieldLabel}>Nombre</span>
                            <input
                                className={styles.fieldInput}
                                type="text"
                                value={form.nombre}
                                onChange={(event) =>
                                    updateField("nombre", event.target.value)
                                }
                                placeholder="Ej. Distribuidora XYZ"
                                autoFocus
                            />
                        </label>

                        <label className={styles.field}>
                            <span className={styles.fieldLabel}>
                                Documento / NIT
                            </span>
                            <input
                                className={styles.fieldInput}
                                type="text"
                                value={form.nit}
                                onChange={(event) =>
                                    updateField("nit", event.target.value)
                                }
                                placeholder="Opcional"
                            />
                        </label>

                        <label className={styles.field}>
                            <span className={styles.fieldLabel}>Teléfono</span>
                            <input
                                className={styles.fieldInput}
                                type="text"
                                value={form.telefono}
                                onChange={(event) =>
                                    updateField("telefono", event.target.value)
                                }
                                placeholder="Opcional"
                            />
                        </label>

                        <label className={styles.field}>
                            <span className={styles.fieldLabel}>Correo</span>
                            <input
                                className={styles.fieldInput}
                                type="email"
                                value={form.correo}
                                onChange={(event) =>
                                    updateField("correo", event.target.value)
                                }
                                placeholder="Opcional"
                            />
                        </label>

                        <label className={styles.field}>
                            <span className={styles.fieldLabel}>Ciudad</span>
                            <input
                                className={styles.fieldInput}
                                type="text"
                                value={form.ciudad}
                                onChange={(event) =>
                                    updateField("ciudad", event.target.value)
                                }
                                placeholder="Opcional"
                            />
                        </label>

                        <label className={styles.field}>
                            <span className={styles.fieldLabel}>País</span>
                            <input
                                className={styles.fieldInput}
                                type="text"
                                value={form.pais}
                                onChange={(event) =>
                                    updateField("pais", event.target.value)
                                }
                                placeholder="Opcional"
                            />
                        </label>

                        <label className={styles.field + " " + styles.full}>
                            <span className={styles.fieldLabel}>Dirección</span>
                            <input
                                className={styles.fieldInput}
                                type="text"
                                value={form.direccion}
                                onChange={(event) =>
                                    updateField("direccion", event.target.value)
                                }
                                placeholder="Opcional"
                            />
                        </label>

                        <label className={styles.field + " " + styles.full}>
                            <span className={styles.fieldLabel}>
                                Observaciones
                            </span>
                            <textarea
                                className={styles.fieldTextarea}
                                value={form.observaciones}
                                onChange={(event) =>
                                    updateField(
                                        "observaciones",
                                        event.target.value,
                                    )
                                }
                                placeholder="Notas útiles sobre el proveedor"
                                rows="3"
                            />
                        </label>

                        <label className={styles.field + " " + styles.full}>
                            <span className={styles.fieldLabel}>Estado</span>
                            <select
                                className={styles.fieldSelect}
                                value={form.activo ? "true" : "false"}
                                onChange={(event) =>
                                    updateField(
                                        "activo",
                                        event.target.value === "true",
                                    )
                                }
                            >
                                <option value="true">Activo</option>
                                <option value="false">Inactivo</option>
                            </select>
                        </label>

                        <label className={styles.field + " " + styles.full}>
                            <span className={styles.fieldLabel}>Tipo</span>
                            <select
                                className={styles.fieldSelect}
                                value={form.id_caja_tercero}
                                onChange={(event) => updateField("id_caja_tercero", event.target.value)}
                                disabled={enCola}
                                title={enCola ? "El tipo solo se puede cambiar con conexión" : undefined}
                            >
                                <option value="">Proveedor de productos</option>
                                <option value="3">Tercero de Recargas</option>
                                <option value="2">Tercero de Chance</option>
                            </select>
                        </label>
                    </div>

                    {enCola ? (
                        <p className={`${styles.alert} ${styles.alertInfo}`}>
                            {conectado
                                ? "Este proveedor aún no se ha sincronizado: el cambio se guardará en este equipo y se enviará junto con él."
                                : "Sin conexión: se guardará en este equipo y se enviará solo cuando vuelva la conexión. Los terceros de Recargas y Chance solo se crean con conexión."}
                        </p>
                    ) : null}

                    {error ? (
                        <p className={`${styles.alert} ${styles.alertDanger}`}>
                            {error}
                        </p>
                    ) : null}

                    <footer className={styles.modalFooter}>
                        <button
                            type="button"
                            className={`${styles.button} ${styles.buttonGhost}`}
                            onClick={onClose}
                            disabled={isSubmitting}
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            className={`${styles.button} ${styles.buttonPrimary}`}
                            disabled={isSubmitting}
                        >
                            {isSubmitting
                                ? "Guardando..."
                                : initialData?.id_proveedor
                                  ? "Actualizar"
                                  : "Crear"}
                        </button>
                    </footer>
                </form>
            </div>
        </div>
    );
}
