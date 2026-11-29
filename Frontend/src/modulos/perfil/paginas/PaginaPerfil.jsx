import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import usePerfil from "@/modulos/perfil/hooks/usePerfil";
import stylesPersonal from "@/modulos/perfil/estilos/PaginaPerfil.module.scss";
import { Cargando } from "@/compartido/componentes/Cargando";
import { MensajeError } from "@/compartido/componentes/MensajeError";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import { errorGrave, notificar } from "@/compartido/utilidades/notificaciones";

export default function PaginaPerfil() {
    const { user } = useSesion();
    const {
        perfil,
        isLoadingPerfil,
        errorPerfil,
        actualizarDatos,
        cambiarPassword,
        actualizarImagen,
        isActualizando,
        isCambiandoPassword,
        isSubiendoImagen
    } = usePerfil(user.id);

    const [form, setForm] = useState({
        nombre: "",
        correo: "",
        usuario: ""
    });

    const [passwords, setPasswords] = useState({
        actual: "",
        nueva: "",
        confirmar: ""
    });

    const [showPassword, setShowPassword] = useState({
        actual: false,
        nueva: false,
        confirmar: false
    });

    useEffect(() => {
        if (perfil) {
            setForm({
                nombre: perfil.nombre || "",
                correo: perfil.correo || "",
                usuario: perfil.usuario || ""
            });
        }
    }, [perfil]);

    if (isLoadingPerfil) return <Cargando />;
    if (errorPerfil)
        return <MensajeError msg="Error al cargar el perfil" errorCode={errorPerfil} />;

    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
    };

    const handleGuardar = async () => {
        try {
            // El correo es opcional: dejarlo vacío lo quita de la cuenta.
            await actualizarDatos({
                nombre: form.nombre.trim(),
                usuario: form.usuario.trim(),
                correo: form.correo.trim(),
            });
            notificar("Datos actualizados");
        } catch (error) {
            errorGrave("No se pudieron guardar los datos", error);
        }
    };

    const handlePassword = async () => {
        if (passwords.nueva !== passwords.confirmar) {
            notificar("Las contraseñas no coinciden", "warning");
            return;
        }
        if (passwords.nueva.length < 8) {
            notificar("La nueva contraseña debe tener al menos 8 caracteres", "warning");
            return;
        }
        try {
            await cambiarPassword(passwords);
            setPasswords({ actual: "", nueva: "", confirmar: "" });
            notificar("Contraseña actualizada");
        } catch (error) {
            errorGrave("No se pudo cambiar la contraseña", error);
        }
    };

    const handleImagen = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            await actualizarImagen(file);
            notificar("Imagen actualizada");
        } catch (error) {
            errorGrave("No se pudo subir la imagen", error);
        }
    };

    const toggleVisibility = (field) => {
        setShowPassword((prev) => ({
            ...prev,
            [field]: !prev[field]
        }));
    };

    return (
        <motion.main
            className={stylesPersonal["perfil-container"]}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
        >
            <motion.div
                className={stylesPersonal.container}
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.3 }}
            >
                <h2 className={stylesPersonal.title}>Mi Perfil</h2>

                {/* Imagen de perfil */}
                <section className={`${stylesPersonal["imagen-section"]}`}>
                    <ImagenPrevia 
                        src={perfil?.imagen}
                        alt="imagen de perfil"
                        className={stylesPersonal["imagen-perfil"]}
                        fallback={<i className="bx bx-user"></i>}
                        zoom={false}
                    />
                    <label
                        htmlFor="imagen"
                        className={`${stylesPersonal["btn-subir"]} btn btn-primary`}
                    >
                        Cambiar imagen
                        <input
                            id="imagen"
                            type="file"
                            accept="image/*"
                            onChange={handleImagen}
                            disabled={isSubiendoImagen}
                        />
                    </label>
                </section>

                {/* Datos personales */}
                <section className={`${stylesPersonal.datos}`}>
                    <h3>Información Personal</h3>

                    <div className={stylesPersonal.grupo}>
                        <label>Nombre</label>
                        <input
                            name="nombre"
                            value={form.nombre}
                            onChange={handleChange}
                            placeholder="Tu nombre"
                        />
                    </div>

                    <div className={stylesPersonal.grupo}>
                        <label>Correo</label>
                        <input
                            name="correo"
                            value={form.correo}
                            onChange={handleChange}
                            placeholder="correo@ejemplo.com"
                        />
                    </div>

                    <div className={stylesPersonal.grupo}>
                        <label>Usuario</label>
                        <input
                            name="usuario"
                            value={form.usuario}
                            onChange={handleChange}
                            placeholder="Usuario"
                        />
                    </div>

                    <button
                        className="btn btn-primary"
                        onClick={handleGuardar}
                        disabled={isActualizando}
                    >
                        {isActualizando ? "Guardando..." : "Guardar cambios"}
                    </button>
                </section>

                {/* Cambio de contraseña */}
                <motion.section
                    className={`${stylesPersonal["password-section"]}`}
                    initial={{ opacity: 0 }}
                    whileInView={{ opacity: 1 }}
                    transition={{ delay: 0.5 }}
                >
                    <h3>Cambiar Contraseña</h3>

                    {/* Contraseña actual */}
                    <div className={stylesPersonal.grupo}>
                        <label>Contraseña actual</label>
                        <div className={stylesPersonal["input-password"]}>
                            <input
                                type={showPassword.actual ? "text" : "password"}
                                value={passwords.actual}
                                onChange={(e) =>
                                    setPasswords({
                                        ...passwords,
                                        actual: e.target.value
                                    })
                                }
                                placeholder="Contraseña actual"
                            />
                            <i
                                className={`bx ${showPassword.actual ? "bx-show" : "bx-hide"}`}
                                onClick={() => toggleVisibility("actual")}
                            ></i>
                        </div>
                    </div>

                    {/* Nueva contraseña */}
                    <div className={stylesPersonal.grupo}>
                        <label>Nueva contraseña</label>
                        <div className={stylesPersonal["input-password"]}>
                            <input
                                type={showPassword.nueva ? "text" : "password"}
                                value={passwords.nueva}
                                onChange={(e) =>
                                    setPasswords({
                                        ...passwords,
                                        nueva: e.target.value
                                    })
                                }
                                placeholder="Nueva contraseña"
                            />
                            <i
                                className={`bx ${showPassword.nueva ? "bx-show" : "bx-hide"}`}
                                onClick={() => toggleVisibility("nueva")}
                            ></i>
                        </div>
                    </div>

                    {/* Confirmar contraseña */}
                    <div className={stylesPersonal.grupo}>
                        <label>Confirmar contraseña</label>
                        <div className={stylesPersonal["input-password"]}>
                            <input
                                type={showPassword.confirmar ? "text" : "password"}
                                value={passwords.confirmar}
                                onChange={(e) =>
                                    setPasswords({
                                        ...passwords,
                                        confirmar: e.target.value
                                    })
                                }
                                placeholder="Confirmar nueva contraseña"
                            />
                            <i
                                className={`bx ${showPassword.confirmar ? "bx-show" : "bx-hide"}`}
                                onClick={() => toggleVisibility("confirmar")}
                            ></i>
                        </div>
                    </div>

                    <button
                        className="btn btn-primary"
                        onClick={handlePassword}
                        disabled={isCambiandoPassword}
                    >
                        {isCambiandoPassword ? "Actualizando..." : "Cambiar contraseña"}
                    </button>
                </motion.section>
            </motion.div>
        </motion.main>
    );
}
