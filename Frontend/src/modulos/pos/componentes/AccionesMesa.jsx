import {
    CreditCard,
    Receipt,
    Smartphone,
    Dice5,
    Search,
    PackagePlus,
    Trash2,
    Repeat,
} from "lucide-react";
import styles from "@/modulos/pos/estilos/Mesas.module.scss";
import { POS_CONFIG } from "@/modulos/pos/configuracion/pos.configuracion";

function Hotkey({ value }) {
    if (!value) return null;
    return <kbd className={styles.hotkey}>{value}</kbd>;
}

export default function AccionesMesa({
    onCerrarVenta,
    onCerrarDeuda,
    onRecarga,
    onChance,
    onAdicional,
    onConsultarProducto,
    onDescartarMesa,
    onAgregarRonda,
    cantidadRondas = 0,
}) {
    const { HOTKEYS } = POS_CONFIG;
    

    return (
        <div className={styles.acciones}>
            <hr />

            <button className={styles.venta} onClick={onCerrarVenta}>
                <CreditCard size={18} />
                <span>Cerrar venta</span>
                <Hotkey value={HOTKEYS.CERRAR_VENTA.key} />
            </button>

            <button className={styles.deuda} onClick={onCerrarDeuda}>
                <Receipt size={18} />
                <span>Cerrar deuda</span>
                <Hotkey value={HOTKEYS.CERRAR_DEUDA.key} />
            </button>

            {onAgregarRonda && (
                <>
                    <hr />
                    <button onClick={onAgregarRonda} title="Repite la última ronda y permite ajustarla">
                        <Repeat size={18} />
                        <span>Agregar ronda{cantidadRondas ? ` (${cantidadRondas})` : ""}</span>
                        <Hotkey value={HOTKEYS.AGREGAR_RONDA.key} />
                    </button>
                </>
            )}

            <hr />

            <button onClick={onRecarga}>
                <Smartphone size={18} />
                <span>Agregar recarga</span>
                <Hotkey value={HOTKEYS.AGREGAR_RECARGA.key} />
            </button>

            <button onClick={onChance}>
                <Dice5 size={18} />
                <span>Agregar chance</span>
                <Hotkey value={HOTKEYS.AGREGAR_CHANCE.key} />
            </button>

            <button onClick={onAdicional}>
                <PackagePlus size={18} />
                <span>Agregar adicional</span>
            </button>

            <hr />

            <button onClick={onConsultarProducto}>
                <Search size={18} />
                <span>Consultar producto</span>
                <Hotkey value={HOTKEYS.CONSULTAR_PRODUCTO.key} />
            </button>

            {onDescartarMesa && (
                <button onClick={onDescartarMesa} title="Borra la mesa sin registrar venta ni deuda">
                    <Trash2 size={18} />
                    <span>Descartar mesa</span>
                </button>
            )}
        </div>
    );
}
