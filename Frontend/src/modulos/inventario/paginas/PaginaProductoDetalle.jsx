import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import styles from "@/modulos/inventario/estilos/Gestion.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import FormularioProducto from "@/modulos/inventario/componentes/FormularioProducto";
import FormularioPresentacion from "@/modulos/inventario/componentes/FormularioPresentacion";
import useProducto from "@/modulos/inventario/hooks/useProducto";
import { formatMoney } from "@/compartido/utilidades/formato";
import { notificar } from "@/compartido/utilidades/notificaciones";
import {
    etiquetasPresentacion,
    imagenProducto,
    nombreUnidadBase,
    presentacionesOrdenadas,
    reglasPresentacion,
    textoDesglose,
    textoEquivalencia,
} from "@/compartido/utilidades/presentaciones";

/**
 * Panel del producto (decisión A8): datos generales y presentaciones.
 * Aquí se crean y editan las presentaciones con sus reglas; el stock por almacén
 * se gestiona en el panel de stock (Inventario y stock).
 */
export default function PaginaProductoDetalle() {
    const { idProducto } = useParams();
    const { producto, cargando, error, actualizarProducto, guardarPresentacion } = useProducto(idProducto);

    const [editandoDatos, setEditandoDatos] = useState(false);
    // undefined: cerrado · null: nueva · objeto: edición
    const [presentacionEditada, setPresentacionEditada] = useState(undefined);

    if (cargando) return <Cargando />;
    if (error) {
        return <MensajeError msg={error.estado === 404 ? "El producto no existe." : error.message} />;
    }
    if (!producto) return null;

    const presentaciones = presentacionesOrdenadas(producto);
    const unidad = nombreUnidadBase(producto);

    const guardarDatos = async (datos) => {
        await actualizarProducto(datos);
        setEditandoDatos(false);
        notificar("Producto actualizado");
    };

    const guardar = async (datos, idPresentacion) => {
        await guardarPresentacion({ idPresentacion, datos });
        setPresentacionEditada(undefined);
        notificar(idPresentacion ? "Presentación actualizada" : "Presentación creada");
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
                        {producto.marca?.categoria?.nombre} · {producto.marca?.nombre} · Unidad base: <b>{unidad}</b>
                    </p>
                    {producto.descripcion && <p>{producto.descripcion}</p>}
                    <div className={styles.etiquetas}>
                        <Etiqueta tipo={producto.activo ? "exito" : "neutro"}>{producto.activo ? "Activo" : "Inactivo"}</Etiqueta>
                        {producto.bajo_minimo && (
                            <Etiqueta tipo="peligro" icono="bx bx-error">
                                Bajo mínimo
                            </Etiqueta>
                        )}
                    </div>
                </div>

                <div className={styles.cifra}>
                    <strong>{producto.stock_actual}</strong>
                    <span>{unidad} en total · mínimo {producto.stock_minimo}</span>
                    <span>{textoDesglose(producto)}</span>
                </div>

                <div className={ui.grupoBotones}>
                    <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={() => setEditandoDatos(true)}>
                        <i className="bx bx-edit" aria-hidden="true" />
                        Editar datos
                    </button>
                    <Link className={ui.boton} to={`/inventario/almacenes/${producto.id_producto}`}>
                        <i className="bx bx-building" aria-hidden="true" />
                        Stock por almacén
                    </Link>
                    <Link className={ui.boton} to={`/inventario/movimientos?producto=${producto.id_producto}`}>
                        <i className="bx bx-transfer" aria-hidden="true" />
                        Movimientos
                    </Link>
                </div>
            </section>

            <section className={styles.seccion}>
                <header>
                    <h3>Presentaciones</h3>
                    <button
                        type="button"
                        className={`${ui.boton} ${ui.primario}`}
                        onClick={() => setPresentacionEditada(null)}
                        disabled={!producto.activo}
                        title={producto.activo ? undefined : "Activa el producto para agregar presentaciones"}
                    >
                        <i className="bx bx-plus" aria-hidden="true" />
                        Nueva presentación
                    </button>
                </header>

                {presentaciones.length === 0 ? (
                    <EstadoVacio icono="bx bx-package" titulo="Sin presentaciones" />
                ) : (
                    <div className={styles.grilla}>
                        {presentaciones.map((presentacion) => (
                            <TarjetaPresentacion
                                key={presentacion.id_presentacion}
                                producto={producto}
                                presentacion={presentacion}
                                alEditar={() => setPresentacionEditada(presentacion)}
                            />
                        ))}
                    </div>
                )}
            </section>

            {editandoDatos && (
                <FormularioProducto
                    open
                    modoEdicion
                    soloDatosProducto
                    producto={producto}
                    onClose={() => setEditandoDatos(false)}
                    onSubmit={guardarDatos}
                />
            )}

            {presentacionEditada !== undefined && (
                <FormularioPresentacion
                    producto={producto}
                    presentacion={presentacionEditada}
                    alGuardar={guardar}
                    alCerrar={() => setPresentacionEditada(undefined)}
                />
            )}
        </main>
    );
}

function TarjetaPresentacion({ producto, presentacion, alEditar }) {
    const reglas = reglasPresentacion(presentacion, producto);
    const tipoStock = presentacion.es_unidad_base ? "sueltas" : "selladas";

    return (
        <article className={`${styles.tarjeta} ${presentacion.activo === false ? styles.tarjetaInactiva : ""}`}>
            <div className={styles.cabecera}>
                <div className={styles.imagen}>
                    <ImagenPrevia src={presentacion.imagen} alt={presentacion.nombre} fallback={<i className="bx bx-package" />} />
                </div>
                <div className={styles.titulo}>
                    <h3>{presentacion.nombre}</h3>
                    <span>{textoEquivalencia(presentacion, producto)}</span>
                </div>
            </div>

            <div className={styles.etiquetas}>
                {etiquetasPresentacion(presentacion).map((etiqueta) => (
                    <Etiqueta key={etiqueta.texto} tipo={etiqueta.tipo}>
                        {etiqueta.texto}
                    </Etiqueta>
                ))}
            </div>

            <div className={styles.metricas}>
                <span className={styles.precio}>
                    {presentacion.permite_venta === false ? "No se vende" : formatMoney(presentacion.precio_venta)}
                </span>
                <span>
                    <strong>{presentacion.total_presentacion ?? 0}</strong> {tipoStock}
                </span>
            </div>

            <span className={styles.desglose}>
                {presentacion.codigo_barras ? `Código: ${presentacion.codigo_barras}` : "Sin código de barras"}
            </span>

            {reglas.length > 0 && (
                <ul className={styles.reglas}>
                    {reglas.map((regla) => (
                        <li key={regla}>{regla}</li>
                    ))}
                </ul>
            )}

            <div className={styles.accionesTarjeta}>
                <button type="button" className={`${ui.boton} ${ui.pequeno}`} onClick={alEditar}>
                    <i className="bx bx-edit" aria-hidden="true" />
                    Editar
                </button>
            </div>
        </article>
    );
}
