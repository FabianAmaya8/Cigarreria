import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerProductos } from "@/modulos/inventario/servicios/productos.servicio";
import {
    abrirPresentacion,
    ajustarSelladas,
    registrarConsumoPropio,
    transferirStock,
} from "@/modulos/inventario/servicios/inventario.servicio";

const OPERACIONES = {
    apertura: { titulo: "Abrir presentación sellada", admin: false },
    transferencia: { titulo: "Transferir selladas entre almacenes", admin: false },
    consumo: { titulo: "Consumo propio", admin: true },
    ajuste: { titulo: "Ajustar unidades selladas", admin: true },
};

/**
 * Operaciones de inventario por presentación (REGLAS.md §5):
 * apertura y transferencia (personal); consumo propio y ajuste (administrador).
 */
export default function ModalOperacionInventario({ item, esAdmin, onClose }) {
    const queryClient = useQueryClient();
    const { data: productos = [] } = useQuery({ queryKey: llaves.productos.todos, queryFn: obtenerProductos });
    const producto = productos.find((p) => p.id_producto === item.id_producto);
    const presentaciones = useMemo(
        () => [...(producto?.presentaciones || [])].sort((a, b) => a.cantidad_base - b.cantidad_base),
        [producto],
    );

    const disponibles = Object.entries(OPERACIONES).filter(([, op]) => esAdmin || !op.admin);
    const [operacion, setOperacion] = useState(disponibles[0][0]);
    const [idAlmacen, setIdAlmacen] = useState(item.almacenes[0]?.id_almacen || 2);
    const [idPresentacion, setIdPresentacion] = useState("");
    const [cantidad, setCantidad] = useState("");
    const [motivo, setMotivo] = useState("");

    const selladasAqui = item.almacenes.find((a) => a.id_almacen === Number(idAlmacen))?.presentaciones_selladas || [];
    const opciones = operacion === "consumo"
        ? presentaciones
        : presentaciones.filter((p) => p.cantidad_base > 1);

    const ejecutar = useMutation({
        mutationFn: async () => {
            const base = { id_presentacion: Number(idPresentacion), id_almacen: Number(idAlmacen) };
            if (operacion === "apertura") return abrirPresentacion({ ...base, cantidad: Number(cantidad) });
            if (operacion === "consumo") return registrarConsumoPropio({ ...base, cantidad: Number(cantidad), motivo });
            if (operacion === "ajuste") return ajustarSelladas({ ...base, cantidad_sellada: Number(cantidad), motivo });
            return transferirStock({
                id_producto: item.id_producto,
                id_presentacion: Number(idPresentacion),
                id_almacen_origen: Number(idAlmacen),
                id_almacen_destino: Number(idAlmacen) === 1 ? 2 : 1,
                cantidad: Number(cantidad),
            });
        },
        onSuccess: () => {
            [llaves.inventario.todo, llaves.productos.todos, llaves.catalogo.todos].forEach((queryKey) =>
                queryClient.invalidateQueries({ queryKey }),
            );
        },
    });

    const requiereMotivo = operacion === "consumo" || operacion === "ajuste";
    const valido = idPresentacion && cantidad !== "" && Number(cantidad) >= (operacion === "ajuste" ? 0 : 1)
        && (!requiereMotivo || motivo.trim().length >= 3);

    async function confirmar() {
        try {
            await ejecutar.mutateAsync();
            Swal.fire({ icon: "success", title: "Operación registrada", timer: 1500, showConfirmButton: false });
            onClose();
        } catch (error) {
            Swal.fire({ icon: "error", title: "No se pudo completar", text: error?.message });
        }
    }

    return (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "grid", placeItems: "center", zIndex: 50 }} onClick={onClose}>
            <div style={{ background: "var(--card-bg)", color: "var(--texto)", borderRadius: 14, padding: "1.2rem", width: "min(480px, 95vw)", display: "grid", gap: ".6rem" }} onClick={(e) => e.stopPropagation()}>
                <h3>{item.nombre_producto}</h3>

                <select value={operacion} onChange={(e) => { setOperacion(e.target.value); setIdPresentacion(""); }}>
                    {disponibles.map(([clave, op]) => <option key={clave} value={clave}>{op.titulo}</option>)}
                </select>

                <select value={idAlmacen} onChange={(e) => setIdAlmacen(e.target.value)}>
                    {item.almacenes.map((a) => <option key={a.id_almacen} value={a.id_almacen}>{a.nombre_almacen}</option>)}
                </select>

                <select value={idPresentacion} onChange={(e) => setIdPresentacion(e.target.value)}>
                    <option value="">Presentación...</option>
                    {opciones.map((p) => {
                        const selladas = selladasAqui.find((s) => s.id_presentacion === p.id_presentacion)?.cantidad_sellada;
                        return (
                            <option key={p.id_presentacion} value={p.id_presentacion}>
                                {p.nombre} ({p.cantidad_base} u.){selladas !== undefined ? ` · ${selladas} selladas` : ""}
                            </option>
                        );
                    })}
                </select>

                <input
                    type="number"
                    min={operacion === "ajuste" ? 0 : 1}
                    placeholder={operacion === "ajuste" ? "Nueva cantidad sellada" : "Cantidad"}
                    value={cantidad}
                    onChange={(e) => setCantidad(e.target.value)}
                />

                {requiereMotivo && (
                    <input placeholder="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                )}

                {operacion === "transferencia" && (
                    <small>Se transfiere al otro almacén. Las unidades sueltas se transfieren con el botón Transferir.</small>
                )}

                <div style={{ display: "flex", gap: ".5rem", justifyContent: "flex-end" }}>
                    <button type="button" onClick={onClose}>Cancelar</button>
                    <button type="button" disabled={!valido || ejecutar.isPending} onClick={confirmar}>
                        {ejecutar.isPending ? "Guardando..." : "Confirmar"}
                    </button>
                </div>
            </div>
        </div>
    );
}
