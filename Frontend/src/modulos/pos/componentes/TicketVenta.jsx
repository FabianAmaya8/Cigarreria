import FilaProducto from "@/modulos/pos/componentes/FilaProducto";
import FilaDistinto from "@/modulos/pos/componentes/FilaDistinto";
import styles from "@/modulos/pos/estilos/FilaProducto.module.scss";

export default function TicketVenta({
    productos = [],
    recargas = [],
    chance = [],
    onEditarProducto,
    onEditarDistinto,
    formatearPrecio,
}) {
    if (!productos.length && !recargas.length && !chance.length) {
        return (
            <div className={styles.empty}>
                No hay nada en la mesa
            </div>
        );
    }

    // 🔹 Unificamos recargas y chance
    const distintos = [
        ...recargas.map((r) => ({
            ...r,
            tipo: "recarga",
            id: r.id_recarga,
        })),
        ...chance.map((c) => ({
            ...c,
            tipo: "chance",
            id: c.id_chance,
        })),
    ];

    return (
        <div className={styles.lista}>
            {/* PRODUCTOS */}
            {!productos.length ? null :
                (<div className={styles.row + " " + styles.titulo}>
                    <span>Producto</span>
                    <span>Cantidad</span>
                    <span>Precio</span>
                    <span>Sub Total</span>
                    <span>Borrar</span>
                </div>)
            }

            {productos.map((p) => (
                <FilaProducto
                    key={p.id_producto + " " + p.id_almacen}
                    producto={p}
                    onIncrement={() =>
                        onEditarProducto(p.id_producto, p.cantidad + 1)
                    }
                    onDecrement={() =>
                        onEditarProducto(p.id_producto, p.cantidad - 1)
                    }
                    onChangeCantidad={(cantidad) =>
                        onEditarProducto(p.id_producto, cantidad)
                    }
                    onRemove={() =>
                        onEditarProducto(p.id_producto, 0)
                    }
                    formatearPrecio={formatearPrecio}
                />
            ))}

            {!recargas.length && !chance.length ? null :
                (<div className={styles.row + " " + styles.titulo}>
                    <span>Recarga / Chance</span>
                    <span>Cantidad</span>
                    <span className={styles.subtotalGrande}>Sub Total</span>
                    <span>Borrar</span>
                </div>)
            }

            {/* RECARGAS + CHANCE */}
            {distintos.map((d) => (
                <FilaDistinto
                    key={`${d.tipo}-${d.id}`}
                    distinto={d}
                    tipo={d.tipo}
                    onConfirmCantidad={(valor) =>
                        onEditarDistinto(d.tipo, valor, d.id)
                    }
                    onRemove={() =>
                        onEditarDistinto(d.tipo, 0, d.id)
                    }
                    formatearPrecio={formatearPrecio}
                />
            ))}
        </div>
    );
}
