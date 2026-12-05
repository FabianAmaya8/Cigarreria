import { useEffect, useState } from "react";
import styles from "@/modulos/pos/estilos/FilaProducto.module.scss";
import { Trash2, CircleStar } from 'lucide-react';

export default function FilaDistinto({
    distinto,
    tipo,
    onConfirmCantidad,
    onRemove,
    formatearPrecio
}) {
    const [valorLocal, setValorLocal] = useState(distinto.valor);

    useEffect(() => {
        setValorLocal(distinto.valor);
    }, [distinto.valor]);

    return (
        <div className={styles.row}>
            <div className={styles.distintoGrande}>
                <div className={styles.nombre}>
                    <span>{tipo.toUpperCase()} #{distinto.id}</span>
                    <span>{distinto.descripcion ? ` ${distinto.descripcion}` : ""}</span>
                </div>
            </div>

            <div className={styles.controles}>
                <input
                    type="number"
                    min={1}
                    value={valorLocal}
                    onChange={(e) =>
                        setValorLocal(Number(e.target.value))
                    }
                />

                <button
                    className={styles.ok}
                    onClick={() =>
                        onConfirmCantidad(valorLocal)
                    }
                >
                    <CircleStar />
                </button>
            </div>

            <div className={styles.subtotalGrande}>
                {formatearPrecio(distinto.valor)}
            </div>

            <button className={styles.remove} onClick={onRemove}>
                <Trash2 />
            </button>
        </div>
    );
}
