import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import styles from "@/modulos/pos/estilos/FilaProducto.module.scss";
import { Trash2, CircleMinus, CirclePlus, Warehouse, ShoppingBasket } from 'lucide-react';


export default function FilaProducto({
    producto,
    onIncrement,
    onDecrement,
    onChangeCantidad,
    onRemove,
    formatearPrecio,
}) {
    return (
        <div className={styles.row}>
            <div className={styles.imagen}>
                <ImagenPrevia  src={producto.imagen} alt={producto.nombre_presentacion} />
            </div>

            <div className={styles.nombre}>
                {producto.id_almacen === 1 ? <Warehouse color="var(--azul-500)"/> : <ShoppingBasket color="var(--azul-500)"/>} {producto.nombre}
                {producto.nombre_presentacion ? ` · ${producto.nombre_presentacion}` : ""}
            </div>

            <div className={styles.controles}>
                <button onClick={onDecrement}>
                    <CircleMinus />
                </button>

                <input
                    type="number"
                    value={producto.cantidad}
                    min={1}
                    onChange={(e) =>
                        onChangeCantidad(Number(e.target.value))
                    }
                />

                <button onClick={onIncrement}>
                    <CirclePlus />
                </button>
            </div>

            <div className={styles.subtotal}>
                {formatearPrecio(producto.precio_unitario)}
            </div>
            
            <div className={styles.subtotal}>
                {formatearPrecio(producto.subtotal)}
            </div>

            <button className={styles.remove} onClick={onRemove}>
                <Trash2 />
            </button>
        </div>
    );
}
