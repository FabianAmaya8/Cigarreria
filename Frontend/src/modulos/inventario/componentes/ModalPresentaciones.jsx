import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import styles from "@/modulos/inventario/estilos/Inventario.module.scss";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { formatMoney } from "@/compartido/utilidades/formato";
import { crearPresentacion, actualizarPresentacion } from "@/modulos/inventario/servicios/productos.servicio";

const VACIA = {
    nombre: "",
    cantidad_base: "",
    precio_venta: "",
    codigo_barras: "",
    permite_compra: true,
    permite_venta: true,
    activo: true,
    id_presentacion_destino: "",
    apertura_automatica: false,
    descomponer_al_recibir: false,
    permite_armar_con_sueltas: false,
    imagen: null,
};

const BANDERAS = [
    ["permite_venta", "Se vende en el POS"],
    ["permite_compra", "Se compra a proveedores"],
    ["apertura_automatica", "Se abre sola cuando faltan unidades (p. ej. medio de cigarrillos)"],
    ["descomponer_al_recibir", "Al recibir la compra entra como su destino (p. ej. paca → six packs)"],
    ["permite_armar_con_sueltas", "Se puede armar con unidades sueltas"],
    ["activo", "Activa"],
];

/**
 * Presentaciones de un producto y sus reglas (REGLAS.md §5). La
 * presentación base se edita desde el formulario del producto.
 */
export default function ModalPresentaciones({ producto, onClose }) {
    const queryClient = useQueryClient();
    const [editando, setEditando] = useState(null); // id_presentacion | "nueva" | null
    const [form, setForm] = useState(VACIA);
    const [error, setError] = useState("");

    const presentaciones = [...(producto.presentaciones || [])].sort((a, b) => a.cantidad_base - b.cantidad_base);
    const nombre = (id) => presentaciones.find((p) => p.id_presentacion === Number(id))?.nombre;

    const guardar = useMutation({
        mutationFn: ({ id, datos }) =>
            id === "nueva"
                ? crearPresentacion(producto.id_producto, datos)
                : actualizarPresentacion(producto.id_producto, id, datos),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: llaves.productos.todos });
            queryClient.invalidateQueries({ queryKey: llaves.catalogo.todos });
        },
    });

    function abrir(presentacion) {
        setError("");
        if (!presentacion) {
            setForm(VACIA);
            setEditando("nueva");
            return;
        }
        setForm({
            ...VACIA,
            ...presentacion,
            codigo_barras: presentacion.codigo_barras || "",
            id_presentacion_destino: presentacion.id_presentacion_destino ? String(presentacion.id_presentacion_destino) : "",
            imagen: null,
        });
        setEditando(presentacion.id_presentacion);
    }

    async function enviar(event) {
        event.preventDefault();
        setError("");
        if (!form.nombre.trim() || !(Number(form.cantidad_base) > 0) || form.precio_venta === "") {
            setError("Nombre, equivalencia en unidades y precio son obligatorios.");
            return;
        }
        if ((form.apertura_automatica || form.descomponer_al_recibir) && !form.id_presentacion_destino) {
            setError("La apertura automática y la descomposición requieren una presentación destino.");
            return;
        }

        const datos = {
            nombre: form.nombre.trim(),
            precio_venta: Number(form.precio_venta),
            codigo_barras: form.codigo_barras.trim() || null,
            permite_compra: form.permite_compra,
            permite_venta: form.permite_venta,
            activo: form.activo,
            apertura_automatica: form.apertura_automatica,
            descomponer_al_recibir: form.descomponer_al_recibir,
            permite_armar_con_sueltas: form.permite_armar_con_sueltas,
            // En la edición 0 quita el destino.
            id_presentacion_destino: form.id_presentacion_destino ? Number(form.id_presentacion_destino) : (editando === "nueva" ? null : 0),
            imagen: form.imagen,
        };
        if (!form.es_unidad_base) datos.cantidad_base = Number(form.cantidad_base);

        try {
            await guardar.mutateAsync({ id: editando, datos });
            setEditando(null);
            Swal.fire({ icon: "success", title: "Presentación guardada", timer: 1500, showConfirmButton: false });
        } catch (e) {
            setError(e?.message || "No se pudo guardar la presentación.");
        }
    }

    const destinosPosibles = presentaciones.filter(
        (p) => p.id_presentacion !== editando && Number(p.cantidad_base) < Number(form.cantidad_base || 0),
    );

    return (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "grid", placeItems: "center", zIndex: 50 }} onClick={onClose}>
            <div style={{ background: "var(--card-bg)", color: "var(--texto)", borderRadius: 14, padding: "1.2rem", width: "min(760px, 95vw)", maxHeight: "90vh", overflow: "auto" }} onClick={(e) => e.stopPropagation()}>
                <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h3>Presentaciones de {producto.nombre}</h3>
                    <button type="button" onClick={onClose}><i className="bx bx-x"></i></button>
                </header>

                <table style={{ width: "100%", margin: "1rem 0" }}>
                    <thead>
                        <tr>
                            <th>Nombre</th>
                            <th>Unidades</th>
                            <th>Precio</th>
                            <th>Código</th>
                            <th>Reglas</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        {presentaciones.map((p) => (
                            <tr key={p.id_presentacion}>
                                <td>{p.nombre}{p.es_unidad_base ? " (base)" : ""}</td>
                                <td>{p.cantidad_base}</td>
                                <td>{formatMoney(p.precio_venta)}</td>
                                <td>{p.codigo_barras || "—"}</td>
                                <td>
                                    {p.id_presentacion_destino ? `→ ${nombre(p.id_presentacion_destino)}` : ""}
                                    {p.apertura_automatica ? " · se abre sola" : ""}
                                    {p.descomponer_al_recibir ? " · se descompone al recibir" : ""}
                                    {p.permite_armar_con_sueltas ? " · se arma con sueltas" : ""}
                                    {!p.permite_venta ? " · no se vende" : ""}
                                    {!p.permite_compra ? " · no se compra" : ""}
                                    {!p.activo ? " · inactiva" : ""}
                                </td>
                                <td>
                                    {!p.es_unidad_base && (
                                        <button type="button" className={styles.tablaAccionesBtn} onClick={() => abrir(p)}>
                                            <i className="bx bx-edit"></i>
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                {editando === null ? (
                    <button type="button" className={styles.tablaAccionesBtn} onClick={() => abrir(null)}>
                        <i className="bx bx-plus"></i> Nueva presentación
                    </button>
                ) : (
                    <form onSubmit={enviar} style={{ display: "grid", gap: ".6rem", marginTop: "1rem" }}>
                        <h4>{editando === "nueva" ? "Nueva presentación" : `Editar ${form.nombre}`}</h4>
                        <input placeholder="Nombre (p. ej. Six pack)" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
                        <input type="number" min="1" placeholder="Equivale a (unidades base)" value={form.cantidad_base} disabled={form.es_unidad_base} onChange={(e) => setForm({ ...form, cantidad_base: e.target.value })} />
                        <input type="number" min="0" placeholder="Precio de venta" value={form.precio_venta} onChange={(e) => setForm({ ...form, precio_venta: e.target.value })} />
                        <input placeholder="Código de barras (opcional)" value={form.codigo_barras} onChange={(e) => setForm({ ...form, codigo_barras: e.target.value })} />
                        <label>
                            Se convierte en (destino al abrir o descomponer)
                            <select value={form.id_presentacion_destino} onChange={(e) => setForm({ ...form, id_presentacion_destino: e.target.value })}>
                                <option value="">Sin destino (se abre en unidades base)</option>
                                {destinosPosibles.map((p) => (
                                    <option key={p.id_presentacion} value={p.id_presentacion}>
                                        {p.nombre} ({p.cantidad_base} u.)
                                    </option>
                                ))}
                            </select>
                        </label>
                        {BANDERAS.map(([campo, texto]) => (
                            <label key={campo}>
                                <input type="checkbox" checked={Boolean(form[campo])} onChange={(e) => setForm({ ...form, [campo]: e.target.checked })} /> {texto}
                            </label>
                        ))}
                        <input type="file" accept="image/*" onChange={(e) => setForm({ ...form, imagen: e.target.files?.[0] || null })} />
                        {error && <p style={{ color: "var(--rojo-500)" }}>{error}</p>}
                        <div style={{ display: "flex", gap: ".5rem" }}>
                            <button type="button" onClick={() => setEditando(null)}>Cancelar</button>
                            <button type="submit" className={styles.tablaAccionesBtn} disabled={guardar.isPending}>
                                {guardar.isPending ? "Guardando..." : "Guardar"}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
