import FilaProducto from "@/modulos/pos/componentes/FilaProducto";
import FilaDistinto from "@/modulos/pos/componentes/FilaDistinto";
import styles from "@/modulos/pos/estilos/FilaProducto.module.scss";

export default function TicketVenta({
    productos = [],
    recargas = [],
    chance = [],
    adicionales = [],
    onEditarProducto,
    onEditarDistinto,
    formatearPrecio,
}) {
    if (!productos.length && !recargas.length && !chance.length && !adicionales.length) {
        return (
            <div className={styles.empty}>
                No hay nada en la mesa
            </div>
        );
    }

    // Recargas, chance y adicionales (conceptos que no son productos)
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
        ...adicionales.map((a) => ({
            ...a,
            tipo: "adicional",
            id: a.id_adicional,
        })),
    ];

    return (
        <div className={styles.lista}>
            {/* PRODUCTOS */}
            {!productos.length ? null :
                (<div className={styles.row + " " + styles.titulo}>
                    <span>Imagen</span>
                    <span>Producto</span>
                    <span>Cantidad</span>
                    <span>Precio</span>
                    <span>Sub Total</span>
                    <span>Borrar</span>
                </div>)
            }

            {productos.map((p) => (
                <FilaProducto
                    key={p.id_presentacion + " " + p.id_almacen}
                    producto={p}
                    onIncrement={() =>
                        onEditarProducto(p.id_presentacion, p.cantidad + 1)
                    }
                    onDecrement={() =>
                        onEditarProducto(p.id_presentacion, p.cantidad - 1)
                    }
                    onChangeCantidad={(cantidad) =>
                        onEditarProducto(p.id_presentacion, cantidad)
                    }
                    onRemove={() =>
                        onEditarProducto(p.id_presentacion, 0)
                    }
                    formatearPrecio={formatearPrecio}
                />
            ))}

            {!distintos.length ? null :
                (<div className={styles.row + " " + styles.titulo}>
                    <span className={styles.distintoGrande}>Recarga / Chance / Adicional</span>
                    <span>Cantidad</span>
                    <span className={styles.subtotalGrande}>Sub Total</span>
                    <span>Borrar</span>
                </div>)
            }

            {/* RECARGAS, CHANCE Y ADICIONALES */}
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
