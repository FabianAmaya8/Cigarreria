import styles from "@/modulos/pos/estilos/EncabezadoPos.module.scss";
import logo from "@/recursos/logo.png";
import { POS_CONFIG } from "@/modulos/pos/configuracion/pos.configuracion";
import { Info, X } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useSesion } from "@/modulos/autenticacion/contexto/ContextoSesion";
import { useEffect, useRef, useState } from "react";
import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";

export default function EncabezadoPos({ mesaActiva, apodo, estadoMesa }) {
    const { isAuthenticated } = useSesion();
    const imagen = sessionStorage.getItem("imagen");
    const [teclas, setTeclas] = useState(POS_CONFIG.HOTKEYS);
    const [modalOpen, setModalOpen] = useState(false);

    return (
        <header className={styles.header}>
            <NavLink to="/" className={styles.logo}>
                <img src={logo} alt="Logo" />
            </NavLink>

            <div className={styles.left}>
                <h2>POS</h2>
                <span className={styles.mesa}>
                    Mesa:{" "}
                    <strong>
                        {mesaActiva === POS_CONFIG.MESA_RAPIDA_ID ? "Rápida" : mesaActiva}
                        {apodo ? ` · ${apodo}` : ""}
                    </strong>
                </span>
                <span
                    className={`${styles.estado} ${
                        estadoMesa === "abierta"
                            ? styles.abierta
                            : styles.cerrada
                    }`}
                >
                    {estadoMesa}
                </span>
            </div>

            <button className={styles.teclas} onClick={() => setModalOpen(!modalOpen)}>
                <Info size={18} />
                Ver teclas
            </button>

            {isAuthenticated ?
            (
                <NavLink to="/perfil" className={styles.perfil}>
                    <ImagenPrevia 
                        src={imagen}
                        alt="Imagen de Perfil"
                        zoom={false}
                        fallback={<i className="bx bx-user"></i>}
                    />
                </NavLink>
            ): null}

            <ModalTeclas
                modalOpen={modalOpen}
                setModalOpen={setModalOpen}
                teclas={teclas}
            />
        </header>
    );
}


export function ModalTeclas({ modalOpen, setModalOpen, teclas }) {
    const modalRef = useRef(null);

    // 🔑 Cerrar con Escape
    useEffect(() => {
        if (!modalOpen) return;

        const onKeyDown = (e) => {
            if (e.key === "Escape") {
                setModalOpen(false);
            }
        };

        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [modalOpen, setModalOpen]);

    if (!modalOpen) return null;

    return (
        <div
            className={styles.backdrop}
            onClick={() => setModalOpen(false)}
        >
            <div
                className={styles.modal}
                ref={modalRef}
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
            >
                {/* HEADER */}
                <header className={styles.modalHeader}>
                    <h3>Atajos de teclado</h3>
                    <button
                        className={styles.closeBtn}
                        onClick={() => setModalOpen(false)}
                        aria-label="Cerrar"
                    >
                        <X size={18} />
                    </button>
                </header>

                {/* BODY */}
                <div className={styles.modalBody}>
                    {Object.entries(teclas).map(([accion, { key, label }]) => (
                        <div key={accion} className={styles.teclaRow}>
                            <span className={styles.label}>{label}</span>
                            <kbd className={styles.key}>{key}</kbd>
                        </div>
                    ))}
                </div>

                {/* FOOTER */}
                <footer className={styles.modalFooter}>
                    <button onClick={() => setModalOpen(false)}>
                        Cerrar
                    </button>
                </footer>
            </div>
        </div>
    );
}