import { useEffect, useState } from "react";

import styles from "@/modulos/compras/estilos/Compras.module.scss";

import ModalShell from "@/modulos/compras/componentes/ModalShell";

import { formatMoney } from "@/compartido/utilidades/formato";
import useAlmacenes from "@/modulos/inventario/hooks/useAlmacenes";
import useProductos from "@/modulos/inventario/hooks/useProductos";

const ID_VITRINAS = 2;

/**
 * Qué entra al stock al recibir (mismo criterio que el backend): con
 * "descomponer al recibir" entra como su presentación destino.
 */
function textoEntrada(presentacion, todas, cantidad) {
    if (!presentacion || !cantidad) return null;
    const destino = presentacion.descomponer_al_recibir
        ? todas.find((p) => p.id_presentacion === presentacion.id_presentacion_destino)
        : null;
    if (destino && destino.cantidad_base > 0) {
        const resultantes = cantidad * (presentacion.cantidad_base / destino.cantidad_base);
        return `${cantidad} ${presentacion.nombre} → ${resultantes} ${destino.nombre}${destino.es_unidad_base ? " sueltas" : " selladas"}`;
    }
    return `${cantidad} ${presentacion.nombre}${presentacion.es_unidad_base ? " sueltas" : " selladas"}`;
}

function ModalRecepcion({
    open,
    compra,
    onClose,
    onSubmit,
    isSubmitting,
}) {
    const [detalles, setDetalles] = useState([]);
    const [observaciones, setObservaciones] = useState("");
    const [idAlmacen, setIdAlmacen] = useState(String(ID_VITRINAS));
    const { data: almacenes = [] } = useAlmacenes();
    const { productos } = useProductos();
    const [error, setError] = useState("");

    useEffect(() => {
        if (!open || !compra) return;

        setObservaciones("");
        setIdAlmacen(String(ID_VITRINAS));
        setError("");

        setDetalles(
            (compra.detalles || []).map((detalle) => ({
                id_detalle_compra:
                    detalle.id_detalle_compra,
                cantidad_recibida:
                    detalle.cantidad_solicitada || 0,
                precio_recibido:
                    detalle.precio_pedido || "",
            }))
        );
    }, [open, compra]);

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

    async function handleSubmit(event) {
        event.preventDefault();
        setError("");

        try {
            await onSubmit({
                detalles: detalles.map((item) => ({
                    id_detalle_compra:
                        item.id_detalle_compra,
                    cantidad_recibida: Number(
                        item.cantidad_recibida || 0
                    ),
                    precio_recibido:
                        item.precio_recibido === ""
                            ? null
                            : Number(item.precio_recibido),
                })),

                observaciones:
                    observaciones.trim() || null,
                id_almacen_destino: Number(idAlmacen),
            });

            onClose();
        } catch (submissionError) {
            setError(
                submissionError?.message ||
                    "No se pudo registrar la recepción."
            );
        }
    }

    if (!open || !compra) return null;

    return (
        <ModalShell
            open={open}
            title={`Recepción compra #${compra.id_compra}`}
            subtitle="Captura las cantidades recibidas y los precios finales."
            onClose={onClose}
        >
            <form
                className={styles.modalBody}
                onSubmit={handleSubmit}
            >
                <div className={styles.lineList}>
                    {(compra.detalles || []).map(
                        (detalle, index) => (
                            <div
                                key={
                                    detalle.id_detalle_compra
                                }
                                className={`${styles.lineItem} ${styles.lineItemCompact}`}
                            >
                                <div
                                    className={
                                        styles.lineMain
                                    }
                                >
                                    <strong>
                                        {detalle.presentacion?.nombre ||
                                            `Presentación ${detalle.id_presentacion}`}
                                    </strong>

                                    <span>
                                        {
                                            detalle.cantidad_solicitada
                                        }{" "}
                                        solicitados |{" "}
                                        {formatMoney(
                                            detalle.precio_pedido
                                        )}
                                    </span>
                                </div>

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
                                        Recibido
                                    </span>

                                    <input
                                        className={
                                            styles.miniFieldInput
                                        }
                                        type="number"
                                        min="0"
                                        max={
                                            detalle.cantidad_solicitada
                                        }
                                        value={
                                            detalles[index]
                                                ?.cantidad_recibida ??
                                            0
                                        }
                                        onChange={(event) =>
                                            updateDetalle(
                                                index,
                                                "cantidad_recibida",
                                                event.target.value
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
                                        Precio recibido
                                    </span>

                                    <input
                                        className={
                                            styles.miniFieldInput
                                        }
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={
                                            detalles[index]
                                                ?.precio_recibido ??
                                            ""
                                        }
                                        onChange={(event) =>
                                            updateDetalle(
                                                index,
                                                "precio_recibido",
                                                event.target.value
                                            )
                                        }
                                    />
                                </label>
                            </div>
                        )
                    )}
                </div>

                <label className={`${styles.field} ${styles.full}`}>
                    <span className={styles.fieldLabel}>Almacén de destino</span>
                    <select
                        className={styles.fieldSelect}
                        value={idAlmacen}
                        onChange={(event) => setIdAlmacen(event.target.value)}
                    >
                        {almacenes.map((almacen) => (
                            <option key={almacen.id_almacen} value={almacen.id_almacen}>
                                {almacen.nombre}
                            </option>
                        ))}
                    </select>
                </label>

                <section className={`${styles.panel} ${styles.full}`}>
                    <div className={styles.panelHeader}>
                        <div>
                            <h4>Vista previa del stock</h4>
                            <p>Lo que entrará a {almacenes.find((a) => String(a.id_almacen) === idAlmacen)?.nombre || "el almacén"}.</p>
                        </div>
                    </div>
                    <ul className={styles.stack}>
                        {(compra.detalles || []).map((detalle, index) => {
                            const producto = productos.find((p) =>
                                (p.presentaciones || []).some((pr) => pr.id_presentacion === detalle.id_presentacion),
                            );
                            const todas = producto?.presentaciones || [];
                            const presentacion = todas.find((pr) => pr.id_presentacion === detalle.id_presentacion);
                            const texto = textoEntrada(presentacion, todas, Number(detalles[index]?.cantidad_recibida || 0));
                            return texto ? (
                                <li key={detalle.id_detalle_compra}>
                                    {producto?.nombre}: {texto}
                                </li>
                            ) : null;
                        })}
                    </ul>
                </section>

                <label
                    className={`${styles.field} ${styles.full}`}
                >
                    <span className={styles.fieldLabel}>
                        Observaciones
                    </span>

                    <textarea
                        className={styles.fieldTextarea}
                        rows="3"
                        value={observaciones}
                        onChange={(event) =>
                            setObservaciones(
                                event.target.value
                            )
                        }
                    />
                </label>

                {error ? (
                    <p
                        className={`${styles.alert} ${styles.alertDanger}`}
                    >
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
                            ? "Registrando..."
                            : "Registrar recepción"}
                    </button>
                </footer>
            </form>
        </ModalShell>
    );
}

export default ModalRecepcion;