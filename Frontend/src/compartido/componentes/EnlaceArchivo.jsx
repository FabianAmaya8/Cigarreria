import { useEffect, useState } from "react";
import { urlBase } from "@/compartido/servicios/urlBase";

/** Enlace a un archivo guardado por el backend (servido en /uploads). Se abre en otra pestaña. */
export default function EnlaceArchivo({ ruta, children, className }) {
    const [url, setUrl] = useState(null);

    useEffect(() => {
        let vigente = true;
        if (!ruta) {
            setUrl(null);
            return undefined;
        }
        urlBase(`uploads/${ruta}`).then((completa) => vigente && setUrl(completa));
        return () => {
            vigente = false;
        };
    }, [ruta]);

    if (!url) return null;
    return (
        <a href={url} target="_blank" rel="noopener noreferrer" className={className}>
            {children}
        </a>
    );
}
