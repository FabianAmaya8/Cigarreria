import { useMemo, useState } from "react";
import Swal from "sweetalert2";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import {
    useActualizarProveedor,
    useCrearProveedor,
    useHistorialPreciosProveedor,
    useComprasProveedor,
    useProveedor,
    useProductosRelacionadosProveedor,
    useProveedores,
} from "@/modulos/proveedores/hooks/useProveedores";
import styles from "@/modulos/proveedores/estilos/Proveedores.module.scss";
import ModalProveedor from "@/modulos/proveedores/componentes/ModalProveedor";
import ModalDetalleProveedor from "@/modulos/proveedores/componentes/ModalDetalleProveedor";
import EtiquetaPendiente from "@/compartido/componentes/EtiquetaPendiente";
import { esIdLocal } from "@/compartido/servicios/colaOperaciones";


function getProveedorResumen(proveedor) {
    return (
        proveedor?.nit ||
        proveedor?.telefono ||
        proveedor?.correo ||
        "Sin datos de contacto"
    );
}

export default function PaginaProveedores() {
    const [buscar, setBuscar] = useState("");
    const [activo, setActivo] = useState("");
    // Pestañas (decisión F4): proveedores de productos o terceros de Recargas/Chance.
    const [tipo, setTipo] = useState("productos");
    const [openForm, setOpenForm] = useState(false);
    const [proveedorEditar, setProveedorEditar] = useState(null);
    const [proveedorDetalleId, setProveedorDetalleId] = useState(null);

    const filtros = useMemo(
        () => ({
            buscar,
            activo: activo === "" ? undefined : activo === "true",
            tipo: tipo || undefined,
        }),
        [buscar, activo, tipo],
    );

    const { data: proveedores, isLoading, error } = useProveedores(filtros);
    const crearProveedor = useCrearProveedor();
    const actualizarProveedor = useActualizarProveedor();

    const proveedorDetalleQuery = useProveedor(
        proveedorDetalleId,
        Boolean(proveedorDetalleId),
    );
    const productosRelacionadosQuery = useProductosRelacionadosProveedor(
        proveedorDetalleId,
        Boolean(proveedorDetalleId),
    );
    const comprasProveedorQuery = useComprasProveedor(
        proveedorDetalleId,
        Boolean(proveedorDetalleId),
    );
    const historialProveedorQuery = useHistorialPreciosProveedor(
        proveedorDetalleId,
        Boolean(proveedorDetalleId),
    );

    const proveedorDetalle =
        proveedorDetalleQuery.data ||
        proveedores?.find((item) => item.id_proveedor === proveedorDetalleId) ||
        null;

    const stats = useMemo(() => {
        const lista = Array.isArray(proveedores) ? proveedores : [];
        const activos = lista.filter((item) => item.activo).length;
        const inactivos = lista.length - activos;
        const yo = lista.find(
            (item) => item.nombre?.trim()?.toUpperCase() === "YO",
        );
        return {
            total: lista.length,
            activos,
            inactivos,
            yo: yo || null,
        };
    }, [proveedores]);

    // Sin conexión los cambios quedan en la cola y se envían solos al volver (PLAN_OFFLINE.md, B3).
    const avisoEncolado = (titulo) =>
        Swal.fire({
            icon: "info",
            title: titulo,
            text: "Sin conexión: quedó guardado en este equipo y se enviará solo cuando vuelva la conexión.",
        });

    async function handleGuardar(data) {
        if (proveedorEditar?.id_proveedor) {
            const resultado = await actualizarProveedor.mutateAsync({
                idProveedor: proveedorEditar.id_proveedor,
                data,
                proveedor: proveedorEditar,
            });
            if (resultado?._encolado) {
                if (!resultado.sinCambios) avisoEncolado("Cambios guardados sin conexión");
            } else {
                Swal.fire(
                    "Proveedor actualizado",
                    "Los cambios se guardaron correctamente.",
                    "success",
                );
            }
        } else {
            const resultado = await crearProveedor.mutateAsync(data);
            if (resultado?._encolado) {
                avisoEncolado("Proveedor guardado sin conexión");
            } else {
                Swal.fire(
                    "Proveedor creado",
                    "El proveedor fue registrado correctamente.",
                    "success",
                );
            }
        }
        setOpenForm(false);
        setProveedorEditar(null);
    }

    function abrirNuevo() {
        setProveedorEditar(null);
        setOpenForm(true);
    }

    function abrirEdicion(proveedor) {
        setProveedorEditar(proveedor);
        setOpenForm(true);
    }

    if (isLoading) {
        return <Cargando />;
    }

    if (error) {
        return (
            <MensajeError
                msg={error.message || "No se pudieron cargar los proveedores"}
            />
        );
    }

    return (
        <main className={styles.pageShell}>
            <section className={styles.hero}>
                <div className={styles.heroTitle}>
                    <span className={styles.kicker}>Compras y proveedores</span>
                    <h2>Gestión de Proveedores</h2>
                    <p>
                        Controla tus proveedores, su historial de compras, los
                        productos relacionados y el proveedor interno{" "}
                        <strong>YO</strong>.
                    </p>
                </div>
                <div className={styles.heroActions}>
                    <button
                        type="button"
                        className={`${styles.button} ${styles.buttonPrimary}`}
                        onClick={abrirNuevo}
                    >
                        <i className="bx bx-plus" />
                        Nuevo proveedor
                    </button>
                </div>
            </section>

            <nav className={styles.pestanas} aria-label="Tipo de proveedor">
                {[
                    ["productos", "De productos"],
                    ["terceros", "Terceros (Recargas y Chance)"],
                    ["", "Todos"],
                ].map(([valor, texto]) => (
                    <button
                        key={valor || "todos"}
                        type="button"
                        className={`${styles.pestana} ${tipo === valor ? styles.pestanaActiva : ""}`}
                        onClick={() => setTipo(valor)}
                        aria-pressed={tipo === valor}
                    >
                        {texto}
                    </button>
                ))}
            </nav>

            <section className={styles.toolbar}>
                <label className={styles.field}>
                    <span className={styles.fieldLabel}>Buscar</span>
                    <input
                        className={styles.fieldInput}
                        type="search"
                        placeholder="Nombre, NIT, teléfono o correo"
                        value={buscar}
                        onChange={(event) => setBuscar(event.target.value)}
                    />
                </label>
                <label className={styles.field}>
                    <span className={styles.fieldLabel}>Estado</span>
                    <select
                        className={styles.fieldSelect}
                        value={activo}
                        onChange={(event) => setActivo(event.target.value)}
                    >
                        <option value="">Todos</option>
                        <option value="true">Activos</option>
                        <option value="false">Inactivos</option>
                    </select>
                </label>
                <article className={styles.statCard}>
                    <span>Total</span>
                    <strong>{stats.total}</strong>
                </article>
                <article className={styles.statCard}>
                    <span>Activos</span>
                    <strong>{stats.activos}</strong>
                </article>
            </section>

            <section className={styles.section}>
                <div className={styles.sectionHeader}>
                    <div>
                        <h3>Listado de proveedores</h3>
                        <p>
                            Selecciona un proveedor para ver sus compras,
                            productos relacionados e historial de precios.
                        </p>
                    </div>
                    <span className={`${styles.badge} ${styles.badgeInfo}`}>
                        {Array.isArray(proveedores) ? proveedores.length : 0}{" "}
                        registros
                    </span>
                </div>

                <div className={styles.tableWrap}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>Proveedor</th>
                                <th>Contacto</th>
                                <th>Ubicación</th>
                                <th>Estado</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(proveedores || []).map((proveedor) => (
                                <tr key={proveedor.id_proveedor}>
                                    <td data-label="Proveedor">
                                        <div className={styles.stack}>
                                            <strong>{proveedor.nombre}</strong>
                                            <span className={styles.muted}>
                                                {getProveedorResumen(proveedor)}
                                            </span>
                                            {proveedor.nombre
                                                ?.trim()
                                                ?.toUpperCase() === "YO" ? (
                                                <span
                                                    className={`${styles.badge} ${styles.badgeYo}`}
                                                >
                                                    Proveedor interno
                                                </span>
                                            ) : null}
                                            <EtiquetaPendiente pendiente={proveedor._pendiente} />
                                            {proveedor.id_caja_tercero ? (
                                                <span className={`${styles.badge} ${styles.badgeInfo}`}>
                                                    Tercero de {proveedor.id_caja_tercero === 3 ? "Recargas" : "Chance"}
                                                </span>
                                            ) : null}
                                        </div>
                                    </td>
                                    <td data-label="Contacto">
                                        <div className={styles.cardMeta}>
                                            <span>
                                                {proveedor.telefono ||
                                                    "Sin teléfono"}
                                            </span>
                                            <span>
                                                {proveedor.correo ||
                                                    "Sin correo"}
                                            </span>
                                        </div>
                                    </td>
                                    <td data-label="Ubicación">
                                        <div className={styles.cardMeta}>
                                            <span>
                                                {proveedor.ciudad ||
                                                    "Sin ciudad"}
                                            </span>
                                            <span>
                                                {proveedor.pais || "Sin país"}
                                            </span>
                                        </div>
                                    </td>
                                    <td data-label="Estado">
                                        <span
                                            className={`${styles.badge} ${proveedor.activo ? styles.badgeActive : styles.badgeInactive}`}
                                        >
                                            {proveedor.activo
                                                ? "Activo"
                                                : "Inactivo"}
                                        </span>
                                    </td>
                                    <td data-label="Acciones">
                                        <div className={styles.inlineActions}>
                                            {/* Un proveedor creado sin conexión aún no tiene historial en el servidor. */}
                                            {!esIdLocal(proveedor.id_proveedor) && (
                                            <button
                                                type="button"
                                                className={`${styles.button} ${styles.buttonGhost} ${styles.buttonSmall}`}
                                                onClick={() =>
                                                    setProveedorDetalleId(
                                                        proveedor.id_proveedor,
                                                    )
                                                }
                                            >
                                                Ver
                                            </button>
                                            )}
                                            <button
                                                type="button"
                                                className={`${styles.button} ${styles.buttonGhost} ${styles.buttonSmall}`}
                                                onClick={() =>
                                                    abrirEdicion(proveedor)
                                                }
                                            >
                                                Editar
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            <section className={styles.statGrid}>
                <article className={styles.statCard}>
                    <span>Inactivos</span>
                    <strong>{stats.inactivos}</strong>
                </article>
                <article className={styles.statCard}>
                    <span>Proveedor YO</span>
                    <strong>{stats.yo ? "Sí" : "No"}</strong>
                </article>
                <article className={styles.statCard}>
                    <span>Filtro actual</span>
                    <strong>{activo || "Todos"}</strong>
                </article>
                <article className={styles.statCard}>
                    <span>Ruta rápida</span>
                    <strong>Compras / Proveedores</strong>
                </article>
            </section>

            <ModalProveedor
                open={openForm}
                onClose={() => {
                    setOpenForm(false);
                    setProveedorEditar(null);
                }}
                initialData={proveedorEditar}
                isSubmitting={
                    crearProveedor.isPending || actualizarProveedor.isPending
                }
                onSubmit={handleGuardar}
            />

            <ModalDetalleProveedor
                open={Boolean(proveedorDetalleId)}
                onClose={() => setProveedorDetalleId(null)}
                proveedor={proveedorDetalle}
                productos={productosRelacionadosQuery.data || []}
                compras={comprasProveedorQuery.data || []}
                historial={historialProveedorQuery.data || []}
            />
        </main>
    );
}
