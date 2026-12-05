import { useState, useEffect, forwardRef, useImperativeHandle } from "react";
import styles from "@/modulos/pos/estilos/ModalDistinto.module.scss";
import { formatMoney } from "@/compartido/utilidades/formato";
// Sugerencias para adicionales (decisión C6): { descripcion, valor }. Con valor
// null solo se sugiere el texto. Se pueden editar en este archivo.
import adicionalesSugeridos from "@/modulos/pos/configuracion/adicionales-sugeridos.json";

const ModalDistinto = forwardRef(function ModalDistinto({
    open,
    tipo = "recarga",
    onClose,
    onConfirm,
}, ref) {
    const [valor, setValor] = useState("");
    const [descripcion, setDescripcion] = useState("");
    const [indiceSugerido, setIndiceSugerido] = useState("");
    const [cantidad, setCantidad] = useState(1);

    // El adicional exige descripción (p. ej. "Botella rota"); en recarga y chance es opcional.
    const requiereDescripcion = tipo === "adicional";
    const valido = Number(valor) > 0 && (!requiereDescripcion || descripcion.trim().length > 0);
    const sugerido = indiceSugerido === "" ? null : adicionalesSugeridos[Number(indiceSugerido)];
    const conPrecio = sugerido?.valor != null;

    useEffect(() => {
        if (!open) {
            setValor("");
            setDescripcion("");
            setIndiceSugerido("");
            setCantidad(1);
        }
    }, [open]);

    /**
     * Llena descripción y valor desde un adicional sugerido. Con cantidad > 1
     * la descripción queda como "2 × Tinto" y el valor es precio × cantidad.
     * Ambos campos se pueden seguir editando a mano.
     */
    const aplicarSugerido = (item, unidades) => {
        if (!item) return;
        setDescripcion(unidades > 1 ? `${unidades} × ${item.descripcion}` : item.descripcion);
        if (item.valor != null) setValor(String(item.valor * unidades));
    };

    const elegirSugerido = (indice) => {
        setIndiceSugerido(indice);
        setCantidad(1);
        aplicarSugerido(indice === "" ? null : adicionalesSugeridos[Number(indice)], 1);
    };

    const cambiarCantidad = (delta) => {
        const nueva = Math.min(99, Math.max(1, cantidad + delta));
        setCantidad(nueva);
        aplicarSugerido(sugerido, nueva);
    };

    const handleConfirm = () => {
        if (!valido) return;
        onConfirm(Number(valor), descripcion.trim() || null);
    };

    useImperativeHandle(ref, () => ({
        confirmar: handleConfirm,
    }));

    if (!open) return null;

    return (
        <div className={styles.backdrop}>
            <div className={styles.modal}>
                {/* HEADER */}
                <header className={styles.header}>
                    <h3>
                        {{ recarga: "Agregar recarga", chance: "Agregar chance", adicional: "Agregar adicional" }[tipo]}
                    </h3>
                    <button onClick={onClose}>✖</button>
                </header>

                {/* ADICIONALES SUGERIDOS (con precio y cantidad) */}
                {requiereDescripcion && (
                    <div className={`${styles.field} ${styles.sugeridos}`}>
                        <label htmlFor="adicionalSugerido">Adicional sugerido</label>
                        <div className={styles.filaSugerido}>
                            <select
                                id="adicionalSugerido"
                                value={indiceSugerido}
                                onChange={(e) => elegirSugerido(e.target.value)}
                            >
                                <option value="">— Escribir a mano —</option>
                                {adicionalesSugeridos.map((item, indice) => (
                                    <option key={item.descripcion} value={indice}>
                                        {item.descripcion}
                                        {item.valor != null ? ` · ${formatMoney(item.valor)}` : ""}
                                    </option>
                                ))}
                            </select>
                            {conPrecio && (
                                <div className={styles.cantidad} aria-label="Cantidad">
                                    <button type="button" onClick={() => cambiarCantidad(-1)} disabled={cantidad <= 1} aria-label="Quitar uno">
                                        −
                                    </button>
                                    <span>{cantidad}</span>
                                    <button type="button" onClick={() => cambiarCantidad(1)} disabled={cantidad >= 99} aria-label="Agregar uno">
                                        +
                                    </button>
                                </div>
                            )}
                        </div>
                        {conPrecio && (
                            <small className={styles.calculo}>
                                {cantidad} × {formatMoney(sugerido.valor)} = <strong>{formatMoney(sugerido.valor * cantidad)}</strong>
                            </small>
                        )}
                    </div>
                )}

                {/* DESCRIPCIÓN */}
                <div className={styles.field}>
                    <label>{requiereDescripcion ? "Descripción" : "Descripción (opcional)"}</label>
                    <input
                        type="text"
                        maxLength={255}
                        autoFocus={requiereDescripcion}
                        placeholder={requiereDescripcion ? "Ej.: botella rota" : "Ej.: operador o número"}
                        value={descripcion}
                        onChange={(e) => setDescripcion(e.target.value)}
                        list={requiereDescripcion ? "adicionalesSugeridos" : undefined}
                    />
                    {requiereDescripcion && (
                        <datalist id="adicionalesSugeridos">
                            {adicionalesSugeridos.map((item) => (
                                <option key={item.descripcion} value={item.descripcion} />
                            ))}
                        </datalist>
                    )}
                </div>

                {/* CAMPO */}
                <div className={styles.field}>
                    <label>Valor</label>
                    <input
                        type="number"
                        min={1}
                        autoFocus={!requiereDescripcion}
                        placeholder="Ingrese el valor"
                        value={valor}
                        onChange={(e) => setValor(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                // Evita que el atajo global de Enter confirme otra vez (duplicaba el registro).
                                e.preventDefault();
                                e.stopPropagation();
                                handleConfirm();
                            }
                        }}
                    />
                </div>

                {/* ACCIONES */}
                <footer className={styles.footer}>
                    <button onClick={onClose}>
                        Cancelar
                    </button>

                    <button
                        className={styles.confirm}
                        onClick={handleConfirm}
                        disabled={!valido}
                    >
                        Confirmar
                    </button>
                </footer>
            </div>
        </div>
    );
});

export default ModalDistinto;
