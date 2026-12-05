import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { urlBase } from "@/compartido/servicios/urlBase";
import styles from "@/compartido/componentes/ImagenPrevia.module.scss";

export default function ImagenPrevia({
    src,
    alt = "Imagen",
    className = "",
    fallback = null,
    zoom = true, // 👈 nueva prop
}) {
    const [open, setOpen] = useState(false);
    const [finalSrc, setFinalSrc] = useState(null);

    useEffect(() => {
        let isMounted = true;

        async function resolveSrc() {
            if (!src) {
                setFinalSrc(null);
                return;
            }

            const isFullUrl = /^(http|https|blob:|data:)/i.test(src);

            if (isFullUrl) {
                setFinalSrc(src);
            } else {
                const fullUrl = await urlBase(`uploads/${src}`);
                if (isMounted) setFinalSrc(fullUrl);
            }
        }

        resolveSrc();

        return () => {
            isMounted = false;
        };
    }, [src]);

    const handleClick = () => {
        if (zoom) setOpen(true); // 👈 solo abre si está habilitado
    };

    return (
        <>
            {finalSrc ? (
                <img
                    src={finalSrc}
                    alt={alt}
                    className={className}
                    loading="lazy"
                    // Archivo inexistente o roto: se muestra el respaldo en lugar del ícono roto.
                    onError={() => setFinalSrc(null)}
                    onClick={handleClick}
                    style={{ cursor: zoom ? "zoom-in" : "default" }} // 👈 UX
                />
            ) : (
                fallback ? (
                    fallback
                ) : (
                    <div className={styles.fallback}>
                        <i className="bx bx-image"></i>
                    </div>
                )
            )}

            {/* 👇 solo renderiza modal si zoom está activo */}
            {zoom && open &&
                createPortal(
                    <div
                        className={styles.overlay}
                        onClick={() => setOpen(false)}
                    >
                        {finalSrc ? (
                            <img
                                src={finalSrc}
                                alt={alt}
                                loading="lazy"
                            />
                        ) : (
                            fallback
                        )}
                    </div>,
                    document.body
                )}
        </>
    );
}