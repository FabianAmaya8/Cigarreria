import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import styles from "@/modulos/inventario/estilos/Gestion.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import Etiqueta from "@/compartido/ui/Etiqueta";
import ModalOperacionStock from "@/modulos/inventario/componentes/ModalOperacionStock";
import useProducto from "@/modulos/inventario/hooks/useProducto";
import useAlmacenes from "@/modulos/inventario/hooks/useAlmacenes";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import {
    cantidadEn,
    imagenProducto,
    nombreUnidadBase,
    presentacionesOrdenadas,
    textoDesglose,
    textoEquivalencia,
    totalBase,
} from "@/compartido/utilidades/presentaciones";

/** Menú desplegable de acciones de una fila (se cierra al hacer clic fuera o con Escape). */
function MenuAcciones({ acciones }) {
    const [abierto, setAbierto] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        if (!abierto) return undefined;
        const alHacerClic = (evento) => {
            if (ref.current && !ref.current.contains(evento.target)) setAbierto(false);
        };
        const alPresionar = (evento) => evento.key === "Escape" && setAbierto(false);
        document.addEventListener("mousedown", alHacerClic);
        document.addEventListener("keydown", alPresionar);
        return () => {
            document.removeEventListener("mousedown", alHacerClic);
            document.removeEventListener("keydown", alPresionar);
        };
    }, [abierto]);

    if (!acciones.length) return <span />;

    return (
        <div className={styles.menuAcciones} ref={ref}>
            <button
                type="button"
                className={`${ui.boton} ${ui.icono}`}
                onClick={() => setAbierto((valor) => !valor)}
                aria-haspopup="menu"
                aria-expanded={abierto}
                aria-label="Acciones"
            >
                <i className="bx bx-dots-vertical-rounded" aria-hidden="true" />
            </button>
            {abierto && (
                <ul className={styles.listaAcciones} role="menu">
                    {acciones.map((accion) => (
                        <li key={accion.texto}>
                            <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                    setAbierto(false);
                                    accion.alElegir();
                                }}
                            >
                                <i className={accion.icono} aria-hidden="true" />
                                {accion.texto}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

/**
 * Panel de stock de un producto (decisiones A5, A6 y A11): cada almacén con el
 * stock de cada presentación, su total en unidades base y las acciones por
 * presentación. El administrador ve además consumo propio y ajustes.
 */
export default function PaginaStockProducto() {
    const { idProducto } = useParams();
    const { user } = useSesion();
    const esAdmin = user?.rol === 1;
    const { producto, cargando, error } = useProducto(idProducto);
    const { data: almacenes = [], isLoading: cargandoAlmacenes, error: errorAlmacenes } = useAlmacenes();
    const [operacion, setOperacion] = useState(null);

    if (cargando || cargandoAlmacenes) return <Cargando />;
    if (error) return <MensajeError msg={error.estado === 404 ? "El producto no existe." : error.message} />;
    if (errorAlmacenes) return <MensajeError msg={errorAlmacenes.message} />;
    if (!producto) return null;

    const unidad = nombreUnidadBase(producto);
    // Las presentaciones inactivas solo se muestran si todavía tienen existencias.
    const presentaciones = presentacionesOrdenadas(producto).filter((p) => p.activo !== false || p.total_presentacion > 0);

    const accionesDe = (presentacion, almacen) => {
        const cantidad = cantidadEn(presentacion, almacen.id_almacen);
        const hayOtros = almacenes.length > 1;
        const elegir = (tipo) => () => setOperacion({ tipo, presentacion, almacen });
        const acciones = [];
        if (!presentacion.es_unidad_base && cantidad > 0) {
            acciones.push({ texto: "Abrir", icono: "bx bx-package", alElegir: elegir("abrir") });
        }
        if (hayOtros && cantidad > 0) {
            acciones.push({ texto: "Transferir", icono: "bx bx-transfer-alt", alElegir: elegir("transferir") });
        }
        if (esAdmin) {
            acciones.push({ texto: "Consumo propio", icono: "bx bx-coffee", alElegir: elegir("consumo") });
            acciones.push({ texto: "Ajustar cantidad", icono: "bx bx-slider-alt", alElegir: elegir("ajustar") });
        }
        return acciones;
    };

    return (
        <main className={`${styles.contenedor} ${styles.panel}`}>
            <section className={styles.resumen}>
                <div className={`${styles.imagen} ${styles.imagenGrande}`}>
                    <ImagenPrevia src={imagenProducto(producto)} alt={producto.nombre} fallback={<i className="bx bx-image" />} />
                </div>
                <div className={styles.resumenDatos}>
                    <h2>{producto.nombre}</h2>
                    <p>
                        {producto.marca?.categoria?.nombre} · {producto.marca?.nombre}
                    </p>
                    <p>{textoDesglose(producto)}</p>
                    <div className={styles.etiquetas}>
                        {!producto.activo && <Etiqueta tipo="neutro">Producto inactivo</Etiqueta>}
                        {producto.bajo_minimo && (
                            <Etiqueta tipo="peligro" icono="bx bx-error">
                                Bajo mínimo
                            </Etiqueta>
                        )}
                    </div>
                </div>
                <div className={styles.cifra}>
                    <strong>{producto.stock_actual}</strong>
                    <span>
                        {unidad} en total · mínimo {producto.stock_minimo}
                    </span>
                </div>
                <div className={ui.grupoBotones}>
                    <Link className={ui.boton} to={`/inventario/productos/${producto.id_producto}`}>
                        <i className="bx bx-box" aria-hidden="true" />
                        Presentaciones
                    </Link>
                    <Link className={ui.boton} to={`/inventario/movimientos?producto=${producto.id_producto}`}>
                        <i className="bx bx-transfer" aria-hidden="true" />
                        Movimientos
                    </Link>
                </div>
            </section>

            <section className={styles.almacenes}>
                {almacenes.map((almacen) => {
                    const registro = (producto.stock_por_almacen || []).find((a) => a.id_almacen === almacen.id_almacen);
                    return (
                        <article key={almacen.id_almacen} className={styles.almacen}>
                            <header>
                                <h3>
                                    <i className="bx bx-building" aria-hidden="true" />
                                    {almacen.nombre}
                                </h3>
                                <span>
                                    {totalBase(producto, almacen.id_almacen)} {unidad}
                                </span>
                            </header>

                            {!registro ? (
                                <div className={styles.sinRegistro}>
                                    <span>Este producto no tiene registro de stock en {almacen.nombre}.</span>
                                    <button
                                        type="button"
                                        className={`${ui.boton} ${ui.pequeno}`}
                                        onClick={() => setOperacion({ tipo: "crear", almacen })}
                                    >
                                        <i className="bx bx-plus" aria-hidden="true" />
                                        Crear registro
                                    </button>
                                </div>
                            ) : (
                                <ul className={styles.filasStock}>
                                    {presentaciones.map((presentacion) => {
                                        const cantidad = cantidadEn(presentacion, almacen.id_almacen);
                                        return (
                                            <li key={presentacion.id_presentacion} className={styles.filaStock}>
                                                <div>
                                                    {presentacion.nombre}
                                                    <small>
                                                        {textoEquivalencia(presentacion, producto)}
                                                        {presentacion.activo === false ? " · inactiva" : ""}
                                                    </small>
                                                </div>
                                                <div className={styles.cantidad}>
                                                    <strong>{cantidad}</strong>
                                                    <small>{presentacion.es_unidad_base ? "sueltas" : "selladas"}</small>
                                                </div>
                                                <MenuAcciones acciones={accionesDe(presentacion, almacen)} />
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </article>
                    );
                })}
            </section>

            {operacion && (
                <ModalOperacionStock
                    producto={producto}
                    operacion={operacion}
                    almacenes={almacenes}
                    esAdmin={esAdmin}
                    alCerrar={() => setOperacion(null)}
                />
            )}
        </main>
    );
}
