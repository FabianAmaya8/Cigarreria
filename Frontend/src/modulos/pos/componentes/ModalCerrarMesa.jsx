import styles from "@/modulos/pos/estilos/ModalCerrarMesa.module.scss";
import {
    useState,
    useEffect,
    forwardRef,
    useImperativeHandle,
    useRef,
} from "react";
import Select, { components } from "react-select";
import Swal from "sweetalert2";
import {
    X,
    Plus,
    Trash2,
    CheckCircle,
    CreditCard,
    User,
} from "lucide-react";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import { estilosSelect } from "@/compartido/utilidades/estilosSelect";

// Mismo patrón que el backend: letras, números, punto, guion y guion bajo (3 a 50).
const PATRON_USUARIO = /^[A-Za-z0-9._-]{3,50}$/;

if (!crypto.randomUUID) {
    crypto.randomUUID = function () {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            const r = Math.random() * 16 | 0;
            const v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    };
}

const ModalCerrarMesa = forwardRef(function ModalCerrarMesa({
    open,
    tipo,
    total = 0,
    onClose,
    onConfirm,
    formatearPrecio,
    metodosPago = [],
    usuarios = [],
    alCrearCliente,
    // Opcionales (abono parcial desde Mesas): título y observación propios.
    titulo,
    observacionInicial,
}, ref) {
    const [observaciones, setObservaciones] = useState("");
    const [pagos, setPagos] = useState([
        {
            id: crypto.randomUUID(),
            id_metodo: metodosPago?.[0]?.id_metodo || 1,
            monto: total,
        },
    ]);

    const [idUsuarioDeuda, setIdUsuarioDeuda] = useState(null);
    const [usuarioSeleccionado, setUsuarioSeleccionado] = useState(null);
    // Cliente rápido: null = formulario oculto.
    const [nuevoCliente, setNuevoCliente] = useState(null);
    const [errorCliente, setErrorCliente] = useState("");
    const [creandoCliente, setCreandoCliente] = useState(false);

    // =======================
    // REFS PARA AUTOFOCUS
    // =======================
    const inputMontoRef = useRef(null);
    const selectUsuarioRef = useRef(null);

    /* =======================
        EFECTOS
    ======================= */

    useEffect(() => {
        if (!open) return;

        setObservaciones(
            observacionInicial ??
                (tipo === "deuda"
                    ? "Deuda registrada exitosamente."
                    : "Venta cerrada exitosamente.")
        );

        // Autofocus inteligente
        setTimeout(() => {
            if (tipo === "venta" && inputMontoRef.current) {
                inputMontoRef.current.focus();
                inputMontoRef.current.select();
            }

            if (tipo === "deuda" && selectUsuarioRef.current) {
                selectUsuarioRef.current.focus();
            }
        }, 100);
    }, [tipo, open]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!open) {
            setPagos([
                {
                    id: crypto.randomUUID(),
                    id_metodo: metodosPago?.[0]?.id_metodo || 1,
                    monto: total,
                },
            ]);
            setIdUsuarioDeuda(null);
            setUsuarioSeleccionado(null);
            setNuevoCliente(null);
            setErrorCliente("");
        }
    }, [open, total, metodosPago]);

    /* =======================
        CÁLCULOS
    ======================= */

    const totalPagado = pagos.reduce(
        (acc, p) => acc + Number(p.monto || 0),
        0
    );

    /* =======================
        PAGOS
    ======================= */

    const agregarPago = () => {
        const restante = total - totalPagado;

        setPagos([
            ...pagos,
            {
                id: crypto.randomUUID(),
                id_metodo: metodosPago?.[0]?.id_metodo || 1,
                monto: restante > 0 ? restante : 0,
            },
        ]);
    };

    const eliminarPago = (id) => {
        setPagos(pagos.filter((p) => p.id !== id));
    };

    /* =======================
        CONFIRMAR
    ======================= */

    const confirmar = () => {
        if (tipo === "venta" && totalPagado < total) {
            return Swal.fire("Pago insuficiente", "", "warning");
        }

        if (tipo === "deuda" && !idUsuarioDeuda) {
            return Swal.fire("Debe seleccionar un cliente", "", "warning");
        }

        const payload = {
            tipo,
            observaciones,
        };

        if (tipo === "venta") payload.pagos = pagos;
        if (tipo === "deuda") payload.id_usuario_deuda = Number(idUsuarioDeuda);

        onConfirm(payload);
    };

    useImperativeHandle(ref, () => ({ confirmar }));

    /* =======================
        SELECT USUARIOS
    ======================= */

    const etiquetaCliente = (u) => (u.nombre && u.nombre !== u.usuario ? `${u.nombre} (${u.usuario})` : u.usuario);

    const opcionesUsuarios = usuarios.map((u) => ({
        value: u.id_usuario,
        label: etiquetaCliente(u),
        imagen: u.imagen,
    }));

    // Crea el cliente solo con el usuario (nombre = usuario; contraseña inicial = usuario).
    const crearCliente = async () => {
        const usuario = (nuevoCliente || "").trim();
        if (!PATRON_USUARIO.test(usuario)) {
            setErrorCliente("De 3 a 50 letras, números, punto, guion o guion bajo, sin espacios.");
            return;
        }
        setCreandoCliente(true);
        setErrorCliente("");
        try {
            const creado = await alCrearCliente(usuario);
            const opcion = { value: creado.id_usuario, label: etiquetaCliente(creado), imagen: creado.imagen };
            setUsuarioSeleccionado(opcion);
            setIdUsuarioDeuda(creado.id_usuario);
            setNuevoCliente(null);
        } catch (error) {
            setErrorCliente(error?.message || "No se pudo crear el cliente");
        } finally {
            setCreandoCliente(false);
        }
    };

    const CustomOption = (props) => {
        const { data } = props;
        return (
            <components.Option {...props}>
                <div className={styles.optionUser}>
                    <ImagenPrevia src={data.imagen} alt={data.label} zoom={false} fallback={<i className="bx bx-user"></i>}/>
                    <span>{data.label}</span>
                </div>
            </components.Option>
        );
    };

    const CustomSingleValue = (props) => {
        const { data } = props;
        return (
            <components.SingleValue {...props}>
                <div className={styles.optionUser}>
                    <ImagenPrevia src={data.imagen} alt={data.label} zoom={false} fallback={<i className="bx bx-user"></i>}/>
                    <span>{data.label}</span>
                </div>
            </components.SingleValue>
        );
    };

    if (!open) return null;

    /* =======================
        RENDER
    ======================= */

    return (
        <div className={styles.backdrop}>
            <div className={styles.modal}>
                <header>
                    <h3>
                        {titulo ? (
                            <>
                                <CreditCard size={18} /> {titulo}
                            </>
                        ) : tipo === "venta" ? (
                            <>
                                <CreditCard size={18} /> Cerrar venta
                            </>
                        ) : (
                            <>
                                <User size={18} /> Cerrar deuda
                            </>
                        )}
                    </h3>
                    <button type="button" onClick={onClose} aria-label="Cerrar">
                        <X size={18} />
                    </button>
                </header>

                <div className={styles.total}>
                    Total: {formatearPrecio(total)}
                </div>

                {tipo === "venta" && (
                    <div className={styles.pagos}>
                        {pagos.map((p, index) => (
                            <div key={p.id} className={styles.pagoRow}>
                                <select
                                    value={p.id_metodo}
                                    onChange={(e) => {
                                        setPagos(
                                            pagos.map((pg) =>
                                                pg.id === p.id
                                                    ? {
                                                          ...pg,
                                                          id_metodo: Number(
                                                              e.target.value
                                                          ),
                                                      }
                                                    : pg
                                            )
                                        );
                                    }}
                                >
                                    {metodosPago.map((mp) => (
                                        <option
                                            key={mp.id_metodo}
                                            value={mp.id_metodo}
                                        >
                                            {mp.nombre}
                                        </option>
                                    ))}
                                </select>

                                <input
                                    ref={index === 0 ? inputMontoRef : null}
                                    type="number"
                                    inputMode="numeric"
                                    aria-label="Monto"
                                    value={p.monto}
                                    onChange={(e) => {
                                        setPagos(
                                            pagos.map((pg) =>
                                                pg.id === p.id
                                                    ? {
                                                          ...pg,
                                                          monto: Number(
                                                              e.target.value
                                                          ),
                                                      }
                                                    : pg
                                            )
                                        );
                                    }}
                                />

                                {pagos.length > 1 && (
                                    <button
                                        className={styles.deletePago}
                                        onClick={() => eliminarPago(p.id)}
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                )}
                            </div>
                        ))}

                        <button
                            className={styles.addPago}
                            onClick={agregarPago}
                            disabled={totalPagado >= total}
                        >
                            <Plus size={16} /> Agregar método
                        </button>

                        <strong>
                            Pagado: {formatearPrecio(totalPagado)}
                        </strong>

                        {totalPagado > total && (
                            <div className={styles.cambio}>
                                Cambio:{" "}
                                {formatearPrecio(totalPagado - total)}
                            </div>
                        )}
                    </div>
                )}

                {tipo === "deuda" && (
                    <div className={styles.pagos}>
                        <Select
                            ref={selectUsuarioRef}
                            options={opcionesUsuarios}
                            value={usuarioSeleccionado}
                            onChange={(opcion) => {
                                setUsuarioSeleccionado(opcion);
                                setIdUsuarioDeuda(opcion?.value || null);
                            }}
                            components={{
                                Option: CustomOption,
                                SingleValue: CustomSingleValue,
                            }}
                            placeholder="Seleccionar cliente"
                            noOptionsMessage={() => "Sin clientes con ese nombre"}
                            isClearable
                            classNamePrefix="react-select"
                            styles={estilosSelect}
                        />

                        {alCrearCliente && nuevoCliente === null && (
                            <button type="button" className={styles.addPago} onClick={() => setNuevoCliente("")}>
                                <Plus size={16} /> Crear cliente rápido
                            </button>
                        )}

                        {nuevoCliente !== null && (
                            <div className={styles.clienteRapido}>
                                <input
                                    type="text"
                                    value={nuevoCliente}
                                    onChange={(e) => setNuevoCliente(e.target.value)}
                                    onKeyDown={(e) => {
                                        // Enter crea el cliente (no cierra la deuda).
                                        if (e.key === "Enter") {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            crearCliente();
                                        }
                                    }}
                                    placeholder="Usuario del cliente (ej. juan.perez)"
                                    autoFocus
                                    disabled={creandoCliente}
                                />
                                <button type="button" onClick={crearCliente} disabled={creandoCliente}>
                                    {creandoCliente ? "Creando..." : "Crear"}
                                </button>
                                <button type="button" onClick={() => setNuevoCliente(null)} disabled={creandoCliente} aria-label="Cancelar">
                                    <X size={16} />
                                </button>
                                <small>
                                    {errorCliente || "El nombre será el mismo usuario. La contraseña inicial es el usuario y se cambia en el primer ingreso."}
                                </small>
                            </div>
                        )}
                    </div>
                )}

                <textarea
                    placeholder="Observaciones"
                    value={observaciones}
                    onChange={(e) => setObservaciones(e.target.value)}
                />

                <footer>
                    <button onClick={onClose}>Cancelar</button>
                    <button onClick={confirmar}>
                        <CheckCircle size={16} /> Confirmar
                    </button>
                </footer>
            </div>
        </div>
    );
});

export default ModalCerrarMesa;
