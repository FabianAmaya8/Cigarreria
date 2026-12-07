import { useMemo, useState } from "react";
import { Check, Dice5, Minus, PackagePlus, Plus, Smartphone } from "lucide-react";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import { formatMoney } from "@/compartido/utilidades/formato";
import styles from "@/modulos/pos/estilos/ModalAbonoMesa.module.scss";

const CONCEPTOS = [
    { lista: "recargas", campo: "id_recarga", texto: "Recarga", Icono: Smartphone },
    { lista: "chance", campo: "id_chance", texto: "Chance", Icono: Dice5 },
    { lista: "adicionales", campo: "id_adicional", texto: "Adicional", Icono: PackagePlus },
];

const claveLinea = (p) => `${p.id_presentacion}-${p.id_almacen}`;
const claveConcepto = (lista, id) => `${lista}:${id}`;

/** Selección vacía: { cantidades: { claveLinea: n }, conceptos: [claveConcepto] }. */
const seleccionVacia = () => ({ cantidades: {}, conceptos: [] });

/**
 * Convierte la selección en el cuerpo del abono y su total, con los precios de
 * la mesa (los mismos que se cobrarían al cerrarla).
 */
function resumirSeleccion(mesa, seleccion) {
    const productos = (mesa?.productos || [])
        .map((p) => ({ linea: p, cantidad: Math.min(seleccion.cantidades[claveLinea(p)] || 0, p.cantidad) }))
        .filter((x) => x.cantidad > 0);

    const conceptos = CONCEPTOS.flatMap(({ lista, campo }) =>
        (mesa?.[lista] || [])
            .filter((c) => seleccion.conceptos.includes(claveConcepto(lista, c[campo])))
            .map((c) => ({ lista, id: c[campo], valor: Number(c.valor || 0) }))
    );

    const total =
        productos.reduce((s, x) => s + x.cantidad * Number(x.linea.precio_unitario || 0), 0) +
        conceptos.reduce((s, c) => s + c.valor, 0);

    return {
        total,
        unidades: productos.reduce((s, x) => s + x.cantidad, 0),
        cuerpo: {
            productos: productos.map((x) => ({
                id_presentacion: x.linea.id_presentacion,
                id_almacen: x.linea.id_almacen,
                cantidad: x.cantidad,
            })),
            recargas: conceptos.filter((c) => c.lista === "recargas").map((c) => c.id),
            chance: conceptos.filter((c) => c.lista === "chance").map((c) => c.id),
            adicionales: conceptos.filter((c) => c.lista === "adicionales").map((c) => c.id),
        },
    };
}

/**
 * Paso 1 del abono parcial: elegir qué se paga (unidades de cada producto y
 * conceptos). Atajos por ronda: suman los productos y adicionales de esa ronda,
 * sin pasar de lo que queda en la mesa. El pago se hace después con la misma
 * modal de cierre del POS.
 */
export default function ModalAbonoMesa({ mesa, inicial, alCerrar, alContinuar }) {
    const [seleccion, setSeleccion] = useState(inicial || seleccionVacia);
    const resumen = useMemo(() => resumirSeleccion(mesa, seleccion), [mesa, seleccion]);

    const productos = mesa.productos || [];
    const conceptos = CONCEPTOS.flatMap(({ lista, campo, texto, Icono }) =>
        (mesa[lista] || []).map((c) => ({ clave: claveConcepto(lista, c[campo]), texto, Icono, ...c }))
    );
    const rondas = (mesa.rondas || []).filter((r) => r.productos?.length || r.adicionales?.length);

    const cambiarCantidad = (linea, cantidad) =>
        setSeleccion((actual) => ({
            ...actual,
            cantidades: { ...actual.cantidades, [claveLinea(linea)]: Math.max(0, Math.min(linea.cantidad, cantidad)) },
        }));

    const alternarConcepto = (clave) =>
        setSeleccion((actual) => ({
            ...actual,
            conceptos: actual.conceptos.includes(clave) ? actual.conceptos.filter((c) => c !== clave) : [...actual.conceptos, clave],
        }));

    const sumarRonda = (ronda) =>
        setSeleccion((actual) => {
            const cantidades = { ...actual.cantidades };
            ronda.productos.forEach((p) => {
                const linea = productos.find((l) => claveLinea(l) === claveLinea(p));
                if (!linea) return;
                const clave = claveLinea(linea);
                cantidades[clave] = Math.min(linea.cantidad, (cantidades[clave] || 0) + p.cantidad);
            });
            const delaRonda = (mesa.adicionales || [])
                .filter((a) => a.ronda === ronda.numero)
                .map((a) => claveConcepto("adicionales", a.id_adicional));
            return { cantidades, conceptos: [...new Set([...actual.conceptos, ...delaRonda])] };
        });

    const seleccionarTodo = () =>
        setSeleccion({
            cantidades: Object.fromEntries(productos.map((p) => [claveLinea(p), p.cantidad])),
            conceptos: conceptos.map((c) => c.clave),
        });

    const pagaTodo = resumen.total > 0 && Math.round(resumen.total) >= Math.round(Number(mesa.total || 0));

    return (
        <Modal
            titulo={`Abonar · Mesa ${mesa.id_mesa}${mesa.apodo ? ` (${mesa.apodo})` : ""}`}
            subtitulo="Elige lo que se paga ahora. Lo demás sigue en la mesa."
            alCerrar={alCerrar}
            ancho="mediano"
            pie={
                <div className={styles.pie}>
                    <div className={styles.totalPie}>
                        <span>
                            {resumen.unidades} unid.{resumen.cuerpo.recargas.length + resumen.cuerpo.chance.length + resumen.cuerpo.adicionales.length > 0 ? " + conceptos" : ""}
                        </span>
                        <strong>{formatMoney(resumen.total)}</strong>
                    </div>
                    <button type="button" className={ui.boton} onClick={alCerrar}>
                        Cancelar
                    </button>
                    <button
                        type="button"
                        className={`${ui.boton} ${ui.primario}`}
                        disabled={resumen.total <= 0}
                        onClick={() => alContinuar({ seleccion, ...resumen })}
                    >
                        Continuar al pago
                    </button>
                </div>
            }
        >
            <div className={styles.contenido}>
                <div className={styles.atajos}>
                    {rondas.map((ronda) => (
                        <button key={ronda.id_ronda} type="button" onClick={() => sumarRonda(ronda)} title="Suma los productos de esta ronda">
                            <Plus size={14} /> Ronda {ronda.numero}
                        </button>
                    ))}
                    <button type="button" onClick={seleccionarTodo}>
                        <Check size={14} /> Todo
                    </button>
                    <button type="button" onClick={() => setSeleccion(seleccionVacia())} disabled={resumen.total <= 0}>
                        Limpiar
                    </button>
                </div>

                {productos.length > 0 && (
                    <ul className={styles.lineas}>
                        {productos.map((linea) => {
                            const cantidad = Math.min(seleccion.cantidades[claveLinea(linea)] || 0, linea.cantidad);
                            return (
                                <li key={claveLinea(linea)} className={cantidad > 0 ? styles.elegida : undefined}>
                                    <span className={styles.miniatura}>
                                        <ImagenPrevia src={linea.imagen} alt={linea.nombre} zoom={false} fallback={<i className="bx bx-package" aria-hidden="true" />} />
                                    </span>
                                    <div className={styles.info}>
                                        <strong>{linea.nombre}</strong>
                                        <span>
                                            {linea.nombre_presentacion} · {formatMoney(linea.precio_unitario)}
                                        </span>
                                        <small>En la mesa: {linea.cantidad}</small>
                                    </div>
                                    <div className={styles.contador}>
                                        <button type="button" onClick={() => cambiarCantidad(linea, cantidad - 1)} disabled={cantidad === 0} aria-label="Quitar uno">
                                            <Minus size={16} />
                                        </button>
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            min={0}
                                            max={linea.cantidad}
                                            value={cantidad}
                                            onChange={(e) => cambiarCantidad(linea, Number(e.target.value) || 0)}
                                            aria-label={`Unidades de ${linea.nombre} a pagar`}
                                        />
                                        <button type="button" onClick={() => cambiarCantidad(linea, cantidad + 1)} disabled={cantidad >= linea.cantidad} aria-label="Agregar uno">
                                            <Plus size={16} />
                                        </button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}

                {conceptos.length > 0 && (
                    <ul className={styles.conceptos}>
                        {conceptos.map((c) => {
                            const elegido = seleccion.conceptos.includes(c.clave);
                            return (
                                <li key={c.clave}>
                                    <label className={elegido ? styles.elegida : undefined}>
                                        <input type="checkbox" checked={elegido} onChange={() => alternarConcepto(c.clave)} />
                                        <c.Icono size={18} />
                                        <span className={styles.info}>
                                            <strong>{c.texto}</strong>
                                            {c.descripcion && <span>{c.descripcion}</span>}
                                        </span>
                                        <b>{formatMoney(c.valor)}</b>
                                    </label>
                                </li>
                            );
                        })}
                    </ul>
                )}

                {pagaTodo && <p className={ui.aviso}>Se está pagando todo: la mesa quedará cerrada después del pago.</p>}
            </div>
        </Modal>
    );
}
