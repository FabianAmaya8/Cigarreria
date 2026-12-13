import { useState } from "react";
import { useAutenticacion } from "@/modulos/autenticacion/hooks/useAutenticacion";
import styles from "@/modulos/autenticacion/estilos/Autenticacion.module.scss";
import ConfiguracionServidor from "@/compartido/componentes/ConfiguracionServidor";
import { obtenerUrlBackend, obtenerUrlCompilada, restablecerUrlBackend, usaUrlPersonalizada } from "@/compartido/servicios/urlBase";
import { esTauri } from "@/compartido/utilidades/plataforma";
import { notificar } from "@/compartido/utilidades/notificaciones";

const PaginaInicioSesion = () => {
    const { login, loading, error, loginForm, handleLoginChange } = useAutenticacion();
    const [showPassword, setShowPassword] = useState(false);
    // El servidor lo cambia el administrador desde su panel. Aquí solo quedan dos casos de la app
    // instalada: el primer inicio de una instalación que no trae ningún servidor (diálogo obligatorio)
    // y volver al predeterminado si el servidor que guardó el administrador no responde.
    const [sinServidor, setSinServidor] = useState(() => esTauri() && !obtenerUrlBackend());
    const [sinConexion, setSinConexion] = useState(false);
    const puedeRestablecer = sinConexion && usaUrlPersonalizada() && Boolean(obtenerUrlCompilada());

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSinConexion(false);
        try {
            await login(loginForm.identifier, loginForm.password);
        } catch (err) {
            // estado 0 = no se llegó al servidor: se ofrece cambiar la dirección.
            if (err?.estado === 0) setSinConexion(true);
        }
    };

    const usarServidorPredeterminado = () => {
        restablecerUrlBackend();
        setSinConexion(false);
        notificar("Se usará el servidor predeterminado");
    };

    return (
        <main className={styles.authMain}>
            <div className={styles.authContainer}>
                <div className={styles.authCard}>
                    <h1 className={styles.authTitle}>Login</h1>

                    {error && (
                        <div className={styles.errorAlert}>
                            <i className="bx bx-exclamation-circle"></i>
                            <span>{error}</span>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className={styles.authForm}>
                        <div className={styles.formGroup}>
                            <label htmlFor="identifier" className={styles.formLabel}>
                                <i className="bx bx-user"></i>
                                Usuario o Correo
                            </label>
                            <input
                                type="text"
                                id="identifier"
                                className={styles.formInput}
                                placeholder="Tu usuario o correo electrónico"
                                value={loginForm.identifier}
                                onChange={handleLoginChange}
                                required
                            />
                        </div>

                        <div className={styles.formGroup}>
                            <label htmlFor="password" className={styles.formLabel}>
                                <i className="bx bx-lock-alt"></i>
                                Contraseña
                            </label>
                            <div className={styles.inputGroup}>
                                <input
                                    type={showPassword ? "text" : "password"}
                                    id="password"
                                    className={styles.formInputPassword}
                                    placeholder="Tu contraseña"
                                    value={loginForm.password}
                                    onChange={handleLoginChange}
                                    required
                                />
                                <button
                                    type="button"
                                    className={styles.togglePasswordBtn}
                                    onClick={() => setShowPassword(!showPassword)}
                                    title={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                                >
                                    <i className={`bx ${showPassword ? "bx-hide" : "bx-show"}`}></i>
                                </button>
                            </div>
                        </div>

                        <button
                            type="submit"
                            className={styles.submitBtn}
                            disabled={loading}
                        >
                            {loading ? (
                                <>
                                    <i className="bx bx-loader-alt bx-spin"></i>
                                    Cargando...
                                </>
                            ) : (
                                <>
                                    <i className="bx bx-log-in"></i>
                                    Iniciar Sesión
                                </>
                            )}
                        </button>
                    </form>

                    {puedeRestablecer && (
                        <p className={styles.servidor}>
                            <i className="bx bx-server" aria-hidden="true"></i>
                            <span>El servidor configurado por el administrador no responde.</span>
                            <button type="button" className={styles.servidorBoton} onClick={usarServidorPredeterminado}>
                                Usar el servidor predeterminado
                            </button>
                        </p>
                    )}
                </div>
            </div>

            {sinServidor && (
                <ConfiguracionServidor obligatorio alGuardar={() => setSinServidor(false)} />
            )}
        </main>
    );
};


export default PaginaInicioSesion;
