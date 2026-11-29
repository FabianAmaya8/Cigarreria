import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import styles from "@/modulos/usuarios/estilos/Usuarios.module.scss";
import ui from "@/compartido/ui/controles.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import BarraFiltros from "@/compartido/ui/BarraFiltros";
import Paginador from "@/compartido/ui/Paginador";
import Etiqueta, { EstadoVacio } from "@/compartido/ui/Etiqueta";
import { usePaginacion } from "@/compartido/hooks/usePaginacion";
import FormularioUsuario from "@/modulos/usuarios/componentes/FormularioUsuario";
import { useCrearUsuario, useUsuarios } from "@/modulos/usuarios/hooks/useUsuarios";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { nombreRol, ROLES } from "@/modulos/usuarios/utilidades/usuarios.utilidades";
import { normalizar } from "@/compartido/utilidades/texto";
import { notificar } from "@/compartido/utilidades/notificaciones";

/**
 * Usuarios y clientes (decisión E1): una sola pantalla. El vendedor ve y gestiona
 * solo clientes; el administrador ve a todos. Cada tarjeta abre la ficha.
 */
export default function PaginaUsuarios() {
    const navigate = useNavigate();
    const { user } = useSesion();
    const esAdmin = user?.rol === 1;
    const { data: usuarios = [], isLoading, error } = useUsuarios();
    const crearUsuario = useCrearUsuario();

    const [busqueda, setBusqueda] = useState("");
    const [rol, setRol] = useState("");
    const [estado, setEstado] = useState("todos");
    const [creando, setCreando] = useState(false);

    const filtrados = useMemo(() => {
        const termino = normalizar(busqueda);
        return usuarios
            .filter((u) => !rol || String(u.rol) === rol)
            .filter((u) => estado === "todos" || (estado === "activos" ? u.activo : !u.activo))
            .filter((u) => !termino || [u.nombre, u.usuario, u.correo].some((t) => normalizar(t).includes(termino)))
            .sort((a, b) => a.nombre.localeCompare(b.nombre));
    }, [usuarios, busqueda, rol, estado]);

    const paginacion = usePaginacion(filtrados, 24, JSON.stringify([busqueda, rol, estado]));

    const activos = usuarios.filter((u) => u.activo).length;
    const contarRol = (valor) => usuarios.filter((u) => u.rol === valor).length;

    const crear = async (datos) => {
        const creado = await crearUsuario.mutateAsync(datos);
        setCreando(false);
        notificar(esAdmin ? "Usuario creado" : "Cliente creado");
        if (creado?.id_usuario) navigate(`/usuarios/${creado.id_usuario}`);
    };

    if (isLoading) return <Cargando />;
    if (error) return <MensajeError msg={error.message} />;

    return (
        <main className={styles.contenedor}>
            <header className={ui.encabezadoPagina}>
                <div>
                    <h2>{esAdmin ? "Usuarios" : "Clientes"}</h2>
                    <p>{esAdmin ? "Clientes, vendedores y administradores." : "Clientes para asignar deudas y registrar abonos."}</p>
                </div>
            </header>

            <section className={styles.cifras}>
                <div>
                    <span>Total</span>
                    <strong>{usuarios.length}</strong>
                </div>
                <div>
                    <span>Activos</span>
                    <strong>{activos}</strong>
                </div>
                <div>
                    <span>Inactivos</span>
                    <strong>{usuarios.length - activos}</strong>
                </div>
                {esAdmin &&
                    [
                        [1, "Administradores"],
                        [2, "Vendedores"],
                        [3, "Clientes"],
                    ].map(([valor, texto]) => (
                        <div key={valor}>
                            <span>{texto}</span>
                            <strong>{contarRol(valor)}</strong>
                        </div>
                    ))}
            </section>

            <BarraFiltros
                busqueda={busqueda}
                alBuscar={setBusqueda}
                placeholder="Buscar por nombre, usuario o correo..."
                activos={[rol, estado !== "todos"].filter(Boolean).length}
                alLimpiar={() => {
                    setRol("");
                    setEstado("todos");
                }}
                acciones={
                    <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={() => setCreando(true)}>
                        <i className="bx bx-user-plus" aria-hidden="true" />
                        {esAdmin ? "Nuevo usuario" : "Nuevo cliente"}
                    </button>
                }
            >
                {esAdmin && (
                    <select value={rol} onChange={(e) => setRol(e.target.value)} aria-label="Rol">
                        <option value="">Todos los roles</option>
                        {Object.entries(ROLES).map(([valor, texto]) => (
                            <option key={valor} value={valor}>
                                {texto}
                            </option>
                        ))}
                    </select>
                )}
                <select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
                    <option value="todos">Activos e inactivos</option>
                    <option value="activos">Solo activos</option>
                    <option value="inactivos">Solo inactivos</option>
                </select>
            </BarraFiltros>

            {filtrados.length === 0 ? (
                <EstadoVacio icono="bx bx-user" titulo="Sin resultados" texto="Prueba con otra búsqueda o quita algunos filtros." />
            ) : (
                <section className={styles.grilla}>
                    {paginacion.visibles.map((u) => (
                        <Link
                            key={u.id_usuario}
                            to={`/usuarios/${u.id_usuario}`}
                            className={`${styles.tarjeta} ${u.activo ? "" : styles.inactivo}`}
                        >
                            <div className={styles.cabecera}>
                                <div className={styles.avatar}>
                                    <ImagenPrevia src={u.imagen} alt={u.nombre} zoom={false} fallback={<i className="bx bx-user" />} />
                                </div>
                                <div className={styles.datos}>
                                    <h3>{u.nombre}</h3>
                                    <span>@{u.usuario}</span>
                                    <span>{u.correo || "Sin correo"}</span>
                                </div>
                            </div>
                            <div className={styles.etiquetas}>
                                <Etiqueta tipo="info">{nombreRol(u.rol)}</Etiqueta>
                                {!u.activo && <Etiqueta tipo="neutro">Inactivo</Etiqueta>}
                                {u.debe_cambiar_contrasena && <Etiqueta tipo="aviso">Debe cambiar contraseña</Etiqueta>}
                            </div>
                        </Link>
                    ))}
                </section>
            )}

            <Paginador {...paginacion} opciones={[24, 48, 96]} />

            {creando && <FormularioUsuario esAdmin={esAdmin} alGuardar={crear} alCerrar={() => setCreando(false)} />}
        </main>
    );
}
