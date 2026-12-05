import { useMemo, useState } from "react";
import ui from "@/compartido/ui/controles.module.scss";
import styles from "@/modulos/administracion/estilos/Administracion.module.scss";
import useProductos from "@/modulos/inventario/hooks/useProductos";
import useProducto from "@/modulos/inventario/hooks/useProducto";
import useAlmacenes from "@/modulos/inventario/hooks/useAlmacenes";
import useOperacionesInventario from "@/modulos/inventario/hooks/useOperacionesInventario";
import { notificar } from "@/compartido/utilidades/notificaciones";
import { cantidadEn, presentacionBase, presentacionesOrdenadas, textoDesglose } from "@/compartido/utilidades/presentaciones";

/** Motivos frecuentes para no tener que escribirlos cada vez. */
const MOTIVOS = ["Consumo del administrador", "Consumo del personal", "Atención a un invitado"];

/**
 * Registro rápido de consumo propio: producto, almacén, presentación, cantidad y motivo.
 * Descuenta inventario sin venta ni caja; si faltan sueltas, el backend aplica la
 * apertura automática de la presentación (REGLAS §5).
 */
export default function FormularioConsumoPropio() {
    const { productos } = useProductos();
    const { data: almacenes = [] } = useAlmacenes();
    const { consumoPropio } = useOperacionesInventario();

    const [idProducto, setIdProducto] = useState("");
    const [idAlmacen, setIdAlmacen] = useState("");
    const [idPresentacion, setIdPresentacion] = useState("");
    const [cantidad, setCantidad] = useState("1");
    const [motivo, setMotivo] = useState(MOTIVOS[0]);
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    const { producto } = useProducto(idProducto ? Number(idProducto) : null);
    const ordenados = useMemo(
        () => productos.filter((p) => p.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre)),
        [productos],
    );
    const almacen = idAlmacen || (almacenes[0] ? String(almacenes[0].id_almacen) : "");
    const presentaciones = producto ? presentacionesOrdenadas(producto).filter((p) => p.activo !== false) : [];
    const presentacion =
        presentaciones.find((p) => String(p.id_presentacion) === idPresentacion) || presentacionBase(producto) || presentaciones[0];

    const elegirProducto = (valor) => {
        setIdProducto(valor);
        setIdPresentacion("");
        setError("");
    };

    const registrar = async (evento) => {
        evento.preventDefault();
        const numero = Number(cantidad);
        if (!idProducto || !presentacion) return setError("Elige el producto.");
        if (!almacen) return setError("Elige el almacén.");
        if (!Number.isInteger(numero) || numero < 1) return setError("La cantidad debe ser un número entero de 1 o más.");
        if (motivo.trim().length < 3) return setError("Escribe el motivo (mínimo 3 caracteres).");

        setError("");
        setGuardando(true);
        try {
            await consumoPropio({
                id_presentacion: presentacion.id_presentacion,
                id_almacen: Number(almacen),
                cantidad: numero,
                motivo: motivo.trim(),
            });
            notificar("Consumo propio registrado");
            setCantidad("1");
        } catch (fallo) {
            setError(fallo?.message || "No se pudo registrar el consumo.");
        } finally {
            setGuardando(false);
        }
    };

    return (
        <form className={`${ui.formulario} ${ui.tarjeta} ${styles.panel}`} onSubmit={registrar} noValidate>
            <h3>Registrar consumo</h3>
            <div className={ui.fila}>
                <label className={ui.campo}>
                    Producto
                    <select value={idProducto} onChange={(e) => elegirProducto(e.target.value)} autoFocus>
                        <option value="">Elige un producto</option>
                        {ordenados.map((p) => (
                            <option key={p.id_producto} value={p.id_producto}>
                                {p.nombre}
                            </option>
                        ))}
                    </select>
                </label>
                <label className={ui.campo}>
                    Almacén
                    <select value={almacen} onChange={(e) => setIdAlmacen(e.target.value)}>
                        {almacenes.map((a) => (
                            <option key={a.id_almacen} value={a.id_almacen}>
                                {a.nombre}
                            </option>
                        ))}
                    </select>
                </label>
                <label className={ui.campo}>
                    Presentación
                    <select
                        value={presentacion ? String(presentacion.id_presentacion) : ""}
                        onChange={(e) => setIdPresentacion(e.target.value)}
                        disabled={!producto}
                    >
                        {presentaciones.map((p) => (
                            <option key={p.id_presentacion} value={p.id_presentacion}>
                                {p.nombre} ({cantidadEn(p, almacen)} en el almacén)
                            </option>
                        ))}
                    </select>
                </label>
                <label className={ui.campo}>
                    Cantidad
                    <input type="number" min="1" step="1" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
                </label>
            </div>
            <label className={ui.campo}>
                Motivo
                <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} list="motivosConsumoPropio" />
                <datalist id="motivosConsumoPropio">
                    {MOTIVOS.map((m) => (
                        <option key={m} value={m} />
                    ))}
                </datalist>
            </label>
            {producto && almacen && (
                <p className={ui.ayuda}>
                    Existencias en el almacén: {textoDesglose(producto, almacen)}. Si no hay suficientes sueltas, se aplica la
                    apertura automática de la presentación.
                </p>
            )}
            {error && (
                <p className={ui.errorGeneral} role="alert">
                    {error}
                </p>
            )}
            <div className={ui.grupoBotones}>
                <button type="submit" className={`${ui.boton} ${ui.primario}`} disabled={guardando}>
                    <i className="bx bx-coffee" aria-hidden="true" />
                    {guardando ? "Registrando..." : "Registrar consumo"}
                </button>
            </div>
        </form>
    );
}
