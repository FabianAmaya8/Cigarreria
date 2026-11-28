import styles from "@/modulos/pos/estilos/PiePos.module.scss";

export default function PiePos({
    total,
    cantidadItems ,
    productos ,
    recargas ,
    chance ,
    adicionales,
}) {
    return (
        <footer className={styles.footer}>
            <div className={styles.left}>
                <span>Items: {cantidadItems}</span>
                <span>Productos: {productos}</span>
                <span>Recargas: {recargas}</span>
                <span>Chance: {chance}</span>
                <span>Adicionales: {adicionales}</span>
            </div>

            <div className={styles.total}>
                Total: <strong>{total}</strong>
            </div>
        </footer>
    );
}
