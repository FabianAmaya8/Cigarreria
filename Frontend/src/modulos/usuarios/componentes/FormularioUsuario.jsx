import { useState } from "react";
import Modal from "@/compartido/ui/Modal";
import ui from "@/compartido/ui/controles.module.scss";
import { PATRON_CORREO, PATRON_USUARIO, ROLES } from "@/modulos/usuarios/utilidades/usuarios.utilidades";

/**
 * Crear o editar un usuario (decisión E1).
 * - Vendedor: solo clientes; envía nombre, usuario y correo (el backend fija rol 3
 *   y contraseña inicial = usuario con cambio obligatorio).
 * - Administrador: además elige el rol y, al crear, puede fijar una contraseña inicial.
 * El correo es opcional; al editar, dejarlo vacío lo quita.
 */
export default function FormularioUsuario({ usuario, esAdmin, alGuardar, alCerrar }) {
    const editando = Boolean(usuario);
    const [form, setForm] = useState({
        nombre: usuario?.nombre ?? "",
        usuario: usuario?.usuario ?? "",
        correo: usuario?.correo ?? "",
        rol: String(usuario?.rol ?? 3),
        activo: usuario?.activo ?? true,
        contrasena: "",
        forzar_cambio: true,
    });
    const [errores, setErrores] = useState({});
    const [errorGeneral, setErrorGeneral] = useState("");
    const [guardando, setGuardando] = useState(false);

    const cambiar = (evento) => {
        const { name, value, type, checked } = evento.target;
        setForm((previo) => ({ ...previo, [name]: type === "checkbox" ? checked : value }));
        setErrores((previo) => ({ ...previo, [name]: "" }));
    };

    const validar = () => {
        const nuevos = {};
        if (!form.nombre.trim()) nuevos.nombre = "El nombre es obligatorio";
        if (!PATRON_USUARIO.test(form.usuario.trim())) {
            nuevos.usuario = "De 3 a 50 letras, números, punto, guion o guion bajo, sin espacios ni @";
        }
        if (form.correo.trim() && !PATRON_CORREO.test(form.correo.trim())) nuevos.correo = "Correo no válido";
        if (esAdmin && !editando && form.contrasena && form.contrasena.length < 8) {
            nuevos.contrasena = "Mínimo 8 caracteres (o déjala vacía para usar el usuario)";
        }
        setErrores(nuevos);
        return Object.keys(nuevos).length === 0;
    };

    const enviar = async (evento) => {
        evento.preventDefault();
        setErrorGeneral("");
        if (!validar()) return;

        const correo = form.correo.trim();
        const datos = { nombre: form.nombre.trim(), usuario: form.usuario.trim() };
        if (editando) {
            datos.correo = correo || null;
            datos.activo = form.activo;
            if (esAdmin) datos.rol = Number(form.rol);
        } else {
            if (correo) datos.correo = correo;
            if (esAdmin) {
                datos.rol = Number(form.rol);
                if (form.contrasena) {
                    datos.contrasena = form.contrasena;
                    datos.forzar_cambio = form.forzar_cambio;
                }
            }
        }

        setGuardando(true);
        try {
            await alGuardar(datos);
        } catch (error) {
            setErrorGeneral(error?.message || "No se pudo guardar el usuario.");
        } finally {
            setGuardando(false);
        }
    };

    const titulo = editando ? `Editar ${usuario.usuario}` : esAdmin ? "Nuevo usuario" : "Nuevo cliente";

    return (
        <Modal
            titulo={titulo}
            alCerrar={alCerrar}
            bloqueado={guardando}
            pie={
                <>
                    <button type="button" className={ui.boton} onClick={alCerrar} disabled={guardando}>
                        Cancelar
                    </button>
                    <button type="submit" form="formularioUsuario" className={`${ui.boton} ${ui.primario}`} disabled={guardando}>
                        {guardando ? "Guardando..." : "Guardar"}
                    </button>
                </>
            }
        >
            <form id="formularioUsuario" className={ui.formulario} onSubmit={enviar} noValidate>
                <div className={ui.fila}>
                    <label className={ui.campo}>
                        Nombre
                        <input name="nombre" value={form.nombre} onChange={cambiar} autoFocus maxLength={100} />
                        {errores.nombre && <span className={ui.error}>{errores.nombre}</span>}
                    </label>
                    <label className={ui.campo}>
                        Usuario
                        <input name="usuario" value={form.usuario} onChange={cambiar} maxLength={50} autoComplete="off" />
                        {errores.usuario && <span className={ui.error}>{errores.usuario}</span>}
                    </label>
                </div>

                <label className={ui.campo}>
                    Correo (opcional)
                    <input name="correo" type="email" value={form.correo} onChange={cambiar} placeholder="correo@ejemplo.com" />
                    {editando && usuario.correo && <span className={ui.ayuda}>Déjalo vacío para quitar el correo.</span>}
                    {errores.correo && <span className={ui.error}>{errores.correo}</span>}
                </label>

                {esAdmin && (
                    <label className={ui.campo}>
                        Rol
                        <select name="rol" value={form.rol} onChange={cambiar}>
                            {Object.entries(ROLES).map(([valor, texto]) => (
                                <option key={valor} value={valor}>
                                    {texto}
                                </option>
                            ))}
                        </select>
                    </label>
                )}

                {!editando && esAdmin && (
                    <>
                        <label className={ui.campo}>
                            Contraseña inicial (opcional)
                            <input name="contrasena" type="password" value={form.contrasena} onChange={cambiar} autoComplete="new-password" />
                            <span className={ui.ayuda}>Si la dejas vacía, la contraseña inicial es el usuario y se cambia en el primer ingreso.</span>
                            {errores.contrasena && <span className={ui.error}>{errores.contrasena}</span>}
                        </label>
                        {form.contrasena && (
                            <label className={ui.interruptor}>
                                <input type="checkbox" name="forzar_cambio" checked={form.forzar_cambio} onChange={cambiar} />
                                <span className={ui.pista} />
                                <span className={ui.textoInterruptor}>Pedir cambio de contraseña en el primer ingreso</span>
                            </label>
                        )}
                    </>
                )}

                {!editando && !esAdmin && (
                    <p className={ui.aviso}>
                        Se crea como cliente. Su contraseña inicial es el usuario y deberá cambiarla en su primer ingreso.
                    </p>
                )}

                {editando && (
                    <label className={ui.interruptor}>
                        <input type="checkbox" name="activo" checked={form.activo} onChange={cambiar} />
                        <span className={ui.pista} />
                        <span className={ui.textoInterruptor}>
                            {form.activo ? "Activo" : "Inactivo"}
                            <span className={ui.ayuda}>Un usuario inactivo no puede iniciar sesión.</span>
                        </span>
                    </label>
                )}

                {errorGeneral && (
                    <p className={ui.errorGeneral} role="alert">
                        {errorGeneral}
                    </p>
                )}
            </form>
        </Modal>
    );
}
