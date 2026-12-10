import { useState } from "react";
import { useAutenticacion } from "@/modulos/autenticacion/hooks/useAutenticacion";
import styles from "@/modulos/autenticacion/estilos/Autenticacion.module.scss";
import ConfiguracionServidor from "@/compartido/componentes/ConfiguracionServidor";
import { obtenerUrlBackend } from "@/compartido/servicios/urlBase";
import { esTauri } from "@/compartido/utilidades/plataforma";

const PaginaInicioSesion = () => {
    const { login, loading, error, loginForm, handleLoginChange } = useAutenticacion();
    const [showPassword, setShowPassword] = useState(false);
    // App instalada: dirección del servidor visible y editable. Sin servidor, el diálogo es obligatorio.
    const appInstalada = esTauri();
    const [urlServidor, setUrlServidor] = useState(() => obtenerUrlBackend());
    const [mostrarServidor, setMostrarServidor] = useState(() => appInstalada && !obtenerUrlBackend());
    const [sinConexion, setSinConexion] = useState(false);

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

    const alGuardarServidor = (url) => {
        setUrlServidor(url);
        setSinConexion(false);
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

                    {appInstalada && (
                        <p className={styles.servidor}>
                            <i className="bx bx-server" aria-hidden="true"></i>
                            <span>Servidor: {urlServidor || "sin configurar"}</span>
                            <button type="button" className={styles.servidorBoton} onClick={() => setMostrarServidor(true)}>
                                {sinConexion ? "Revisar servidor" : "Cambiar"}
                            </button>
                        </p>
                    )}
                </div>
            </div>

            {mostrarServidor && (
                <ConfiguracionServidor
                    obligatorio={!urlServidor}
                    alCerrar={() => setMostrarServidor(false)}
                    alGuardar={alGuardarServidor}
                />
            )}
        </main>
    );
};


export default PaginaInicioSesion;
