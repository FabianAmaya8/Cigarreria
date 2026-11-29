import { useState } from "react";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import useOperacionesInventario from "@/modulos/inventario/hooks/useOperacionesInventario";
import { notificar } from "@/compartido/utilidades/notificaciones";
import { cantidadEn, nombreUnidadBase } from "@/compartido/utilidades/presentaciones";

/** Títulos y textos de cada operación. */
const OPERACIONES = {
    abrir: { titulo: "Abrir presentación", boton: "Abrir", exito: "Presentación abierta" },
    transferir: { titulo: "Transferir a otro almacén", boton: "Transferir", exito: "Transferencia registrada" },
    consumo: { titulo: "Consumo propio", boton: "Registrar consumo", exito: "Consumo propio registrado" },
    ajustar: { titulo: "Ajustar cantidad", boton: "Guardar ajuste", exito: "Ajuste registrado" },
    crear: { titulo: "Crear registro de stock", boton: "Crear registro", exito: "Registro de stock creado" },
};

/**
 * Operación de stock sobre una presentación en un almacén (decisión A11).
 * operacion = { tipo, presentacion?, almacen }.
 * Apertura, transferencia y crear registro: personal (el vendedor crea en 0).
 * Consumo propio y ajustes: solo administrador.
 */
export default function ModalOperacionStock({ producto, operacion, almacenes, esAdmin, alCerrar }) {
    const operaciones = useOperacionesInventario();
    const { tipo, presentacion, almacen } = operacion;
    const textos = OPERACIONES[tipo];
    const unidad = nombreUnidadBase(producto);
    const esBase = Boolean(presentacion?.es_unidad_base);
    const disponibles = presentacion ? cantidadEn(presentacion, almacen.id_almacen) : 0;
    const otrosAlmacenes = almacenes.filter((a) => a.id_almacen !== almacen.id_almacen);
    const registro = (producto.stock_por_almacen || []).find((a) => a.id_almacen === almacen.id_almacen);

    const [cantidad, setCantidad] = useState(tipo === "ajustar" ? String(disponibles) : tipo === "crear" ? "0" : "1");
    const [destino, setDestino] = useState(otrosAlmacenes[0]?.id_almacen ? String(otrosAlmacenes[0].id_almacen) : "");
    const [motivo, setMotivo] = useState("");
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    const numero = Number(cantidad);
    const requiereMotivo = tipo === "consumo" || (tipo === "ajustar" && !esBase);
    const minimo = tipo === "ajustar" || tipo === "crear" ? 0 : 1;
    const maximo = tipo === "abrir" || tipo === "transferir" ? disponibles : undefined;

    // Apertura: en qué se convierte.
    const destinoApertura = (producto.presentaciones || []).find((p) => p.id_presentacion === presentacion?.id_presentacion_destino);
    const factorApertura = destinoApertura ? presentacion.cantidad_base / destinoApertura.cantidad_base : presentacion?.cantidad_base;

    const validar = () => {
        if (!Number.isInteger(numero) || numero < minimo) return `La cantidad debe ser un número entero de ${minimo} o más.`;
        if (maximo !== undefined && numero > maximo) return `Solo hay ${maximo} disponibles en ${almacen.nombre}.`;
        if (tipo === "transferir" && !destino) return "Elige el almacén de destino.";
        if (requiereMotivo && motivo.trim().length < 3) return "Escribe el motivo (mínimo 3 caracteres).";
        if (tipo === "crear" && !esAdmin && numero !== 0) return "El vendedor solo puede crear el registro con 0 unidades.";
        return "";
    };

    const ejecutar = () => {
        const base = { id_presentacion: presentacion?.id_presentacion, id_almacen: almacen.id_almacen };
        switch (tipo) {
            case "abrir":
                return operaciones.abrir({ ...base, cantidad: numero });
            case "transferir":
                return operaciones.transferir({
                    id_producto: producto.id_producto,
                    id_almacen_origen: almacen.id_almacen,
                    id_almacen_destino: Number(destino),
                    cantidad: numero,
                    // Con una presentación sellada se transfieren selladas; con la base, sueltas.
                    ...(esBase ? {} : { id_presentacion: presentacion.id_presentacion }),
                });
            case "consumo":
                return operaciones.consumoPropio({ ...base, cantidad: numero, motivo: motivo.trim() });
            case "ajustar":
                return esBase
                    ? operaciones.ajustarSueltas({ idInventario: registro.id_inventario, stock: numero })
                    : operaciones.ajustarSelladas({ ...base, cantidad_sellada: numero, motivo: motivo.trim() });
            case "crear":
                return operaciones.crearRegistro({ id_producto: producto.id_producto, id_almacen: almacen.id_almacen, stock: numero });
            default:
                return Promise.reject(new Error("Operación no válida"));
        }
    };

    const enviar = async (evento) => {
        evento.preventDefault();
        const mensaje = validar();
        setError(mensaje);
        if (mensaje) return;
        setGuardando(true);
        try {
            await ejecutar();
            notificar(textos.exito);
            alCerrar();
        } catch (fallo) {
            setError(fallo?.message || "No se pudo completar la operación.");
        } finally {
            setGuardando(false);
        }
    };

    const etiquetaCantidad = {
        abrir: `¿Cuántas ${presentacion?.nombre} abrir?`,
        transferir: esBase ? `¿Cuántas ${unidad} sueltas transferir?` : `¿Cuántas ${presentacion?.nombre} selladas transferir?`,
        consumo: `¿Cuántas ${presentacion?.nombre}?`,
        ajustar: esBase ? `${unidad} sueltas que hay realmente` : `${presentacion?.nombre} selladas que hay realmente`,
        crear: `${unidad} sueltas iniciales`,
    }[tipo];

    return (
        <Modal
            titulo={textos.titulo}
            subtitulo={`${producto.nombre}${presentacion ? ` · ${presentacion.nombre}` : ""} · ${almacen.nombre}`}
            alCerrar={alCerrar}
            bloqueado={guardando}
            ancho="pequeno"
            pie={
                <>
                    <button type="button" className={ui.boton} onClick={alCerrar} disabled={guardando}>
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        form="formularioOperacionStock"
                        className={`${ui.boton} ${tipo === "consumo" || tipo === "ajustar" ? ui.peligro : ui.primario}`}
                        disabled={guardando}
                    >
                        {guardando ? "Guardando..." : textos.boton}
                    </button>
                </>
            }
        >
            <form id="formularioOperacionStock" className={ui.formulario} onSubmit={enviar} noValidate>
                {presentacion && tipo !== "crear" && (
                    <p className={ui.aviso}>
                        Hay <b>{disponibles}</b> {esBase ? `${unidad} sueltas` : `${presentacion.nombre} selladas`} en {almacen.nombre}.
                    </p>
                )}

                {tipo === "crear" && (
                    <p className={ui.aviso}>
                        {esAdmin
                            ? `El producto aún no tiene registro de stock en ${almacen.nombre}. Puedes crearlo con una cantidad inicial de ${unidad} sueltas.`
                            : `El producto aún no tiene registro de stock en ${almacen.nombre}. Se crea con 0 unidades; para cargar existencias usa una compra o pide un ajuste al administrador.`}
                    </p>
                )}

                {(tipo !== "crear" || esAdmin) && (
                    <label className={ui.campo}>
                        {etiquetaCantidad}
                        <input
                            type="number"
                            min={minimo}
                            max={maximo}
                            step="1"
                            value={cantidad}
                            onChange={(e) => setCantidad(e.target.value)}
                            autoFocus
                        />
                    </label>
                )}

                {tipo === "abrir" && numero > 0 && (
                    <p className={ui.ayuda}>
                        Se convertirán en {numero * factorApertura} {destinoApertura ? destinoApertura.nombre : `${unidad} sueltas`}.
                    </p>
                )}

                {tipo === "transferir" && (
                    <label className={ui.campo}>
                        Almacén de destino
                        <select value={destino} onChange={(e) => setDestino(e.target.value)}>
                            {otrosAlmacenes.map((a) => (
                                <option key={a.id_almacen} value={a.id_almacen}>
                                    {a.nombre}
                                </option>
                            ))}
                        </select>
                    </label>
                )}

                {tipo === "consumo" && (
                    <p className={ui.ayuda}>
                        El consumo propio descuenta inventario sin venta ni movimiento de caja. Si no hay suficientes sueltas, se
                        aplican las reglas de apertura automática.
                    </p>
                )}

                {requiereMotivo && (
                    <label className={ui.campo}>
                        Motivo
                        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} placeholder="Ej: Conteo físico, producto dañado..." />
                    </label>
                )}

                {error && (
                    <p className={ui.errorGeneral} role="alert">
                        {error}
                    </p>
                )}
            </form>
        </Modal>
    );
}
