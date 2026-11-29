import { useState, useEffect, forwardRef, useImperativeHandle } from "react";
import styles from "@/modulos/pos/estilos/ModalDistinto.module.scss";
// Sugerencias para adicionales (decisión C6). Se pueden editar en este archivo.
import adicionalesSugeridos from "@/modulos/pos/configuracion/adicionales-sugeridos.json";

const ModalDistinto = forwardRef(function ModalDistinto({
    open,
    tipo = "recarga",
    onClose,
    onConfirm,
}, ref) {
    const [valor, setValor] = useState("");
    const [descripcion, setDescripcion] = useState("");

    // El adicional exige descripción (p. ej. "Botella rota"); en recarga y chance es opcional.
    const requiereDescripcion = tipo === "adicional";
    const valido = Number(valor) > 0 && (!requiereDescripcion || descripcion.trim().length > 0);

    useEffect(() => {
        if (!open) {
            setValor("");
            setDescripcion("");
        }
    }, [open]);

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
                            {adicionalesSugeridos.map((texto) => (
                                <option key={texto} value={texto} />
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
