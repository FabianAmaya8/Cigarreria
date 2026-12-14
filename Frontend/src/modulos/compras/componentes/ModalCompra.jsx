import { useEffect, useRef, useState } from "react";

import styles from "@/modulos/compras/estilos/Compras.module.scss";

import ModalShell from "@/modulos/compras/componentes/ModalShell";
import { diaCalendarioISO, hoyNegocioISO } from "@/compartido/utilidades/fechas";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import useConexion from "@/compartido/hooks/useConexion";
import { colaDisponible, esIdLocal } from "@/compartido/servicios/colaOperaciones";
import {
    borrarBorradorCompra,
    guardarBorradorCompra,
    leerBorradorCompra,
} from "@/modulos/compras/servicios/compras.cola";

const lineaVacia = () => ({ id_presentacion: "", cantidad_solicitada: 1, precio_pedido: "" });

/**
 * mode: "create" (nueva), "edit" (cabecera de una compra del servidor) o "pendiente" (compra creada
 * sin conexión aún sin sincronizar: se corrige completa, productos incluidos; PLAN_OFFLINE.md, B3).
 * En "create" el formulario se guarda como borrador local mientras se escribe.
 */
function ModalCompra({
    open,
    mode,
    initialCompra,
    proveedores = [],
    productos = [],
    onClose,
    onSubmit,
    onCancelarCompra,
    isSubmitting,
}) {
    const { user } = useSesion();
    const { conectado } = useConexion();
    const conDetalles = mode !== "edit";
    const [borradorRecuperado, setBorradorRecuperado] = useState(false);
    // El borrador se guarda solo después de cargar el formulario al abrir.
    const cargado = useRef(false);
    const [form, setForm] = useState({
        id_proveedor: "",
        numero_factura: "",
        fecha_entrega: hoyNegocioISO(),
        observaciones: "",
    });

    // Se compra por presentación (con su factor de conversión); solo las que permiten compra.
    const presentacionesCompra = (productos || []).flatMap((producto) =>
        (producto.presentaciones || [])
            .filter((p) => p.activo && p.permite_compra)
            .map((p) => ({
                id_presentacion: p.id_presentacion,
                etiqueta: `${producto.nombre} · ${p.nombre} (${p.cantidad_base} u.)`,
            })),
    );

    const [detalles, setDetalles] = useState([
        {
            id_presentacion: "",
            cantidad_solicitada: 1,
            precio_pedido: "",
        },
    ]);

    const [error, setError] = useState("");

    useEffect(() => {
        if (!open) {
            cargado.current = false;
            return;
        }

        setError("");
        setBorradorRecuperado(false);

        // Nueva compra: si quedó un borrador (cierre del formulario o de la app), se recupera.
        const borrador = mode === "create" && !initialCompra ? leerBorradorCompra(user?.id) : null;
        if (borrador?.form) {
            setForm({ ...borrador.form });
            setDetalles(borrador.detalles?.length ? borrador.detalles : [lineaVacia()]);
            setBorradorRecuperado(true);
            cargado.current = true;
            return;
        }

        setForm({
            id_proveedor:
                initialCompra?.proveedor?.id_proveedor ||
                initialCompra?.id_proveedor ||
                "",
            numero_factura:
                initialCompra?.numero_factura || "",
            fecha_entrega:
                diaCalendarioISO(initialCompra?.fecha_entrega) || hoyNegocioISO(),
            observaciones:
                initialCompra?.observaciones || "",
        });

        setDetalles(
            mode !== "edit"
                ? initialCompra?.detalles?.length
                    ? initialCompra.detalles.map((detalle) => ({
                          id_presentacion:
                              detalle.id_presentacion || "",
                          cantidad_solicitada:
                              detalle.cantidad_solicitada || 1,
                          precio_pedido:
                              detalle.precio_pedido || "",
                      }))
                    : [
                          {
                              id_presentacion: "",
                              cantidad_solicitada: 1,
                              precio_pedido: "",
                          },
                      ]
                : []
        );
        cargado.current = true;
        // user?.id no cambia con el formulario abierto.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, mode, initialCompra]);

    // Borrador local de la nueva compra, a medida que se escribe.
    useEffect(() => {
        if (!open || mode !== "create" || !cargado.current) return undefined;
        const temporizador = setTimeout(() => guardarBorradorCompra(user?.id, { form, detalles }), 400);
        return () => clearTimeout(temporizador);
    }, [open, mode, form, detalles, user?.id]);

    function descartarBorrador() {
        borrarBorradorCompra(user?.id);
        setBorradorRecuperado(false);
        setForm({ id_proveedor: "", numero_factura: "", fecha_entrega: hoyNegocioISO(), observaciones: "" });
        setDetalles([lineaVacia()]);
    }

    // Va a la cola sin conexión, o si la compra o el proveedor elegido aún no se sincronizan.
    const enCola =
        colaDisponible() && (!conectado || esIdLocal(form.id_proveedor) || esIdLocal(initialCompra?.id_compra));
    const puedeCancelar =
        mode === "pendiente" ||
        (mode === "edit" &&
            initialCompra?.estado_pedido !== "cancelada" &&
            !initialCompra?.fecha_recepcion &&
            Number(initialCompra?.total_pagado || 0) === 0);

    function updateForm(field, value) {
        setForm((current) => ({
            ...current,
            [field]: value,
        }));
    }

    function updateDetalle(index, field, value) {
        setDetalles((current) =>
            current.map((item, itemIndex) =>
                itemIndex === index
                    ? {
                          ...item,
                          [field]: value,
                      }
                    : item
            )
        );
    }

    function addDetalle() {
        setDetalles((current) => [
            ...current,
            {
                id_presentacion: "",
                cantidad_solicitada: 1,
                precio_pedido: "",
            },
        ]);
    }

    function removeDetalle(index) {
        setDetalles((current) =>
            current.filter(
                (_, itemIndex) => itemIndex !== index
            )
        );
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setError("");

        // Un proveedor creado sin conexión conserva su id temporal (la cola lo reemplaza al enviar).
        const idProveedor = esIdLocal(form.id_proveedor)
            ? form.id_proveedor
            : Number(form.id_proveedor || 0);

        if (!idProveedor) {
            setError("Debes seleccionar un proveedor.");
            return;
        }

        if (conDetalles) {
            const lineas = detalles.filter(
                (item) =>
                    item.id_presentacion &&
                    Number(item.cantidad_solicitada) > 0 &&
                    Number(item.precio_pedido) > 0
            );

            if (!lineas.length) {
                setError(
                    "Agrega al menos una línea válida."
                );
                return;
            }

            try {
                await onSubmit({
                    id_proveedor: idProveedor,
                    numero_factura:
                        form.numero_factura.trim() ||
                        null,
                    fecha_entrega:
                        form.fecha_entrega || null,
                    observaciones:
                        form.observaciones.trim() ||
                        null,
                    detalles: lineas.map((item) => ({
                        id_presentacion: Number(
                            item.id_presentacion
                        ),
                        cantidad_solicitada: Number(
                            item.cantidad_solicitada
                        ),
                        precio_pedido: Number(
                            item.precio_pedido
                        ),
                    })),
                });

                if (mode === "create") borrarBorradorCompra(user?.id);
                onClose();
            } catch (submissionError) {
                setError(
                    submissionError?.message ||
                        "No se pudo crear la compra."
                );
            }

            return;
        }

        try {
            await onSubmit({
                id_proveedor: idProveedor,
                numero_factura:
                    form.numero_factura.trim() ||
                    null,
                fecha_entrega:
                    form.fecha_entrega || null,
                observaciones:
                    form.observaciones.trim() ||
                    null,
            });

            onClose();
        } catch (submissionError) {
            setError(
                submissionError?.message ||
                    "No se pudo actualizar la compra."
            );
        }
    }

    if (!open) return null;

    return (
        <ModalShell
            open={open}
            title={
                mode === "create"
                    ? "Nueva compra"
                    : mode === "pendiente"
                      ? "Corregir compra sin sincronizar"
                      : `Editar compra #${initialCompra?.id_compra}`
            }
            subtitle={
                mode === "create"
                    ? "Registra la orden con productos y cantidades."
                    : mode === "pendiente"
                      ? "Aún no llega al servidor: puedes cambiar todo, productos incluidos."
                      : "Actualiza los datos generales antes de la recepción."
            }
            onClose={onClose}
        >
            <form
                className={styles.modalBody}
                onSubmit={handleSubmit}
            >
                <div className={styles.formGrid}>
                    <label className={styles.field}>
                        <span className={styles.fieldLabel}>
                            Proveedor
                        </span>

                        <select
                            className={styles.fieldSelect}
                            value={form.id_proveedor}
                            onChange={(event) =>
                                updateForm(
                                    "id_proveedor",
                                    event.target.value
                                )
                            }
                        >
                            <option value="">
                                Selecciona un proveedor
                            </option>

                            {(proveedores || []).map(
                                (proveedor) => (
                                    <option
                                        key={
                                            proveedor.id_proveedor
                                        }
                                        value={
                                            proveedor.id_proveedor
                                        }
                                    >
                                        {proveedor.nombre}
                                    </option>
                                )
                            )}
                        </select>
                    </label>

                    <label className={styles.field}>
                        <span className={styles.fieldLabel}>
                            Número de factura
                        </span>

                        <input
                            className={styles.fieldInput}
                            value={form.numero_factura}
                            onChange={(event) =>
                                updateForm(
                                    "numero_factura",
                                    event.target.value
                                )
                            }
                            placeholder="Opcional"
                        />
                    </label>

                    <p className={styles.fieldHint}>
                        La factura (PDF o imagen) se sube desde el detalle de la compra, una vez creada.
                    </p>

                    <label className={styles.field}>
                        <span className={styles.fieldLabel}>
                            Fecha de entrega
                        </span>

                        <input
                            className={styles.fieldInput}
                            type="date"
                            value={form.fecha_entrega}
                            onChange={(event) =>
                                updateForm(
                                    "fecha_entrega",
                                    event.target.value
                                )
                            }
                        />
                    </label>

                    <label
                        className={`${styles.field}`}
                    >
                        <span className={styles.fieldLabel}>
                            Observaciones
                        </span>

                        <textarea
                            className={styles.fieldTextarea}
                            rows="3"
                            value={form.observaciones}
                            onChange={(event) =>
                                updateForm(
                                    "observaciones",
                                    event.target.value
                                )
                            }
                        />
                    </label>
                </div>

                {borradorRecuperado ? (
                    <p className={`${styles.alert} ${styles.alertInfo}`}>
                        Se recuperó el borrador que dejaste sin terminar.{" "}
                        <button
                            type="button"
                            className={`${styles.button} ${styles.buttonGhost} ${styles.buttonSmall}`}
                            onClick={descartarBorrador}
                        >
                            Empezar de cero
                        </button>
                    </p>
                ) : null}

                {conDetalles ? (
                    <section className={styles.panel}>
                        <div className={styles.panelHeader}>
                            <div>
                                <h4>Productos</h4>
                                <p>
                                    Agrega cada producto con su
                                    cantidad y precio pedido.
                                </p>
                            </div>

                            <button
                                type="button"
                                className={`${styles.button} ${styles.buttonGhost} ${styles.buttonSmall}`}
                                onClick={addDetalle}
                            >
                                <i className="bx bx-plus" /> Agregar
                                línea
                            </button>
                        </div>

                        <div className={styles.lineList}>
                            {detalles.map(
                                (detalle, index) => (
                                    <div
                                        key={`${index}-${
                                            detalle.id_presentacion ||
                                            "nuevo"
                                        }`}
                                        className={
                                            styles.lineItem
                                        }
                                    >
                                        <label
                                            className={
                                                styles.miniField
                                            }
                                        >
                                            <span
                                                className={
                                                    styles.miniFieldLabel
                                                }
                                            >
                                                Producto
                                            </span>

                                            <select
                                                className={
                                                    styles.miniFieldSelect
                                                }
                                                value={
                                                    detalle.id_presentacion
                                                }
                                                onChange={(
                                                    event
                                                ) =>
                                                    updateDetalle(
                                                        index,
                                                        "id_presentacion",
                                                        event
                                                            .target
                                                            .value
                                                    )
                                                }
                                            >
                                                <option value="">
                                                    Selecciona
                                                </option>

                                                {presentacionesCompra.map((p) => (
                                                    <option key={p.id_presentacion} value={p.id_presentacion}>
                                                        {p.etiqueta}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>

                                        <label
                                            className={
                                                styles.miniField
                                            }
                                        >
                                            <span
                                                className={
                                                    styles.miniFieldLabel
                                                }
                                            >
                                                Cantidad
                                            </span>

                                            <input
                                                className={
                                                    styles.miniFieldInput
                                                }
                                                type="number"
                                                min="1"
                                                value={
                                                    detalle.cantidad_solicitada
                                                }
                                                onChange={(
                                                    event
                                                ) =>
                                                    updateDetalle(
                                                        index,
                                                        "cantidad_solicitada",
                                                        event
                                                            .target
                                                            .value
                                                    )
                                                }
                                            />
                                        </label>

                                        <label
                                            className={
                                                styles.miniField
                                            }
                                        >
                                            <span
                                                className={
                                                    styles.miniFieldLabel
                                                }
                                            >
                                                Precio pedido
                                            </span>

                                            <input
                                                className={
                                                    styles.miniFieldInput
                                                }
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                value={
                                                    detalle.precio_pedido
                                                }
                                                onChange={(
                                                    event
                                                ) =>
                                                    updateDetalle(
                                                        index,
                                                        "precio_pedido",
                                                        event
                                                            .target
                                                            .value
                                                    )
                                                }
                                            />
                                        </label>

                                        <div
                                            className={
                                                styles.lineActions
                                            }
                                        >
                                            <button
                                                type="button"
                                                className={`${styles.button} ${styles.buttonDangerGhost} ${styles.buttonSmall}`}
                                                onClick={() =>
                                                    removeDetalle(
                                                        index
                                                    )
                                                }
                                                disabled={
                                                    detalles.length ===
                                                    1
                                                }
                                            >
                                                Quitar
                                            </button>
                                        </div>
                                    </div>
                                )
                            )}
                        </div>
                    </section>
                ) : (
                    <section className={styles.panel}>
                        <div className={styles.panelHeader}>
                            <div>
                                <h4>Compra sin recepción</h4>
                                <p>
                                    Solo puedes editar los datos
                                    generales.
                                </p>
                            </div>

                            <span
                                className={`${styles.badge} ${styles.badgeWarning}`}
                            >
                                Edición limitada
                            </span>
                        </div>
                    </section>
                )}

                {enCola ? (
                    <p className={`${styles.alert} ${styles.alertInfo}`}>
                        {conectado
                            ? "Esta compra o su proveedor aún no se sincronizan: se guardará en este equipo y se enviará en orden."
                            : "Sin conexión: se guardará en este equipo y se enviará sola cuando vuelva la conexión. La fecha del pedido será la del servidor al recibirla."}
                    </p>
                ) : null}

                {error ? (
                    <p
                        className={`${styles.alert} ${styles.alertDanger}`}
                    >
                        {error}
                    </p>
                ) : null}

                <footer className={styles.modalFooter}>
                    {puedeCancelar && onCancelarCompra ? (
                        <button
                            type="button"
                            className={`${styles.button} ${styles.buttonDangerGhost}`}
                            onClick={async () => {
                                try {
                                    if (await onCancelarCompra(initialCompra)) onClose();
                                } catch (cancelError) {
                                    setError(cancelError?.message || "No se pudo cancelar la compra.");
                                }
                            }}
                            disabled={isSubmitting}
                        >
                            {mode === "pendiente" ? "Descartar compra" : "Cancelar pedido"}
                        </button>
                    ) : null}
                    <button
                        type="button"
                        className={`${styles.button} ${styles.buttonGhost}`}
                        onClick={onClose}
                        disabled={isSubmitting}
                    >
                        Cerrar
                    </button>

                    <button
                        type="submit"
                        className={`${styles.button} ${styles.buttonPrimary}`}
                        disabled={isSubmitting}
                    >
                        {isSubmitting
                            ? "Guardando..."
                            : mode === "create"
                              ? enCola
                                  ? "Guardar sin conexión"
                                  : "Crear compra"
                              : enCola
                                ? "Guardar cambios sin conexión"
                                : "Actualizar compra"}
                    </button>
                </footer>
            </form>
        </ModalShell>
    );
}

export default ModalCompra;