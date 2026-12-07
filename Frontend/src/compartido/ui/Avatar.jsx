import ImagenPrevia from "@/compartido/componentes/ImagenPrevia";
import styles from "@/compartido/ui/Avatar.module.scss";

// Tonos del respaldo con iniciales: rojos, azules y estados de la paleta.
const TONOS = ["rojo", "azul", "verde", "ambar", "azulProfundo", "rojoProfundo"];

/** Iniciales de un nombre: "Juan Pérez" → "JP"; "admin" → "AD". Ignora signos y números. */
function iniciales(nombre = "") {
    const partes = nombre
        .replace(/[^\p{L}\s]/gu, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (partes.length === 0) return "?";
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

/** Tono estable por nombre: la misma persona siempre tiene el mismo color. */
function tonoDe(nombre = "") {
    let suma = 0;
    for (const letra of nombre) suma = (suma * 31 + letra.charCodeAt(0)) >>> 0;
    return TONOS[suma % TONOS.length];
}

/**
 * Foto redonda de un usuario. Sin foto (o si no carga) muestra sus iniciales
 * sobre un color estable de la paleta.
 * tamano: "sm" (28 px) · "md" (36 px) · "lg" (48 px).
 */
export function AvatarUsuario({ src, nombre, tamano = "md", zoom = false }) {
    const respaldo = (
        <span className={`${styles.iniciales} ${styles[tonoDe(nombre || "")]}`} aria-hidden="true">
            {nombre ? iniciales(nombre) : <i className="bx bx-user" />}
        </span>
    );
    return (
        <span className={`${styles.avatar} ${styles[tamano] || ""}`} title={nombre || undefined}>
            <ImagenPrevia src={src} alt={nombre || "Usuario"} className={styles.imagen} fallback={respaldo} zoom={zoom} />
        </span>
    );
}

/**
 * Miniatura cuadrada de un producto o presentación. Se amplía al tocarla;
 * sin imagen muestra el ícono de producto.
 * tamano: "sm" (36 px) · "md" (44 px) · "lg" (56 px).
 */
export function MiniaturaProducto({ src, alt = "Producto", tamano = "md", icono = "bx bx-package" }) {
    return (
        <span className={`${styles.miniatura} ${styles[tamano] || ""}`}>
            <ImagenPrevia
                src={src}
                alt={alt}
                className={styles.imagen}
                fallback={
                    <span className={styles.sinImagen} aria-hidden="true">
                        <i className={icono} />
                    </span>
                }
            />
        </span>
    );
}

/** Avatar con el nombre al lado (celdas de usuario en tablas y listas). */
export function PersonaEnLinea({ src, nombre, detalle, tamano = "sm" }) {
    return (
        <span className={styles.persona}>
            <AvatarUsuario src={src} nombre={nombre} tamano={tamano} />
            <span className={styles.personaTexto}>
                <span>{nombre || "—"}</span>
                {detalle && <small>{detalle}</small>}
            </span>
        </span>
    );
}
