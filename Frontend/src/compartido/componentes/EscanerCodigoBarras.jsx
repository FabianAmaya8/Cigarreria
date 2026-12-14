import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "@/compartido/componentes/EscanerCodigoBarras.module.scss";

// Formatos habituales en productos de tienda (EAN/UPC) y en etiquetas internas (Code 128/39, ITF, QR).
const FORMATOS_NATIVOS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];

const camaraDisponible = () => Boolean(navigator.mediaDevices?.getUserMedia);

function mensajeDeError(error) {
    if (!camaraDisponible()) {
        return "La cámara no está disponible aquí. Usa la app del teléfono o abre el sistema con https.";
    }
    switch (error?.name) {
        case "NotAllowedError":
        case "SecurityError":
            return "No se dio permiso para usar la cámara. Actívalo en los permisos de la app o del navegador.";
        case "NotFoundError":
        case "OverconstrainedError":
            return "No se encontró ninguna cámara en este equipo.";
        case "NotReadableError":
            return "La cámara está ocupada por otra aplicación.";
        default:
            return "No se pudo abrir la cámara.";
    }
}

/** Lector nativo del navegador (Android/Chrome), más rápido y preciso que ZXing cuando existe. */
async function crearLectorNativo() {
    if (!("BarcodeDetector" in window)) return null;
    try {
        const soportados = await window.BarcodeDetector.getSupportedFormats();
        const formatos = FORMATOS_NATIVOS.filter((f) => soportados.includes(f));
        if (!formatos.includes("ean_13")) return null;
        return new window.BarcodeDetector({ formats: formatos });
    } catch {
        return null;
    }
}

/**
 * Ventana que abre la cámara trasera y lee un código de barras.
 * Al leerlo llama a `alDetectar(codigo)` y se cierra. Funciona sin conexión:
 * usa el detector nativo si existe y, si no, ZXing (se carga solo al abrir el escáner).
 */
export default function EscanerCodigoBarras({ alDetectar, alCerrar }) {
    const videoRef = useRef(null);
    // Se guarda en una referencia para no reiniciar la cámara si el formulario se vuelve a dibujar.
    const alDetectarRef = useRef(alDetectar);
    alDetectarRef.current = alDetectar;
    const [error, setError] = useState("");
    const [listo, setListo] = useState(false);

    // Escape cierra solo el escáner, no el formulario que está debajo.
    useEffect(() => {
        const alPresionar = (evento) => {
            if (evento.key !== "Escape") return;
            evento.stopPropagation();
            alCerrar();
        };
        window.addEventListener("keydown", alPresionar, true);
        return () => window.removeEventListener("keydown", alPresionar, true);
    }, [alCerrar]);

    useEffect(() => {
        let cancelado = false;
        let flujo = null;
        let controlesZxing = null;
        let temporizador = null;

        const terminar = (codigo) => {
            if (cancelado) return;
            cancelado = true;
            navigator.vibrate?.(80);
            alDetectarRef.current(String(codigo).trim());
        };

        const iniciar = async () => {
            try {
                if (!camaraDisponible()) throw new Error("sin cámara");
                flujo = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
                    audio: false,
                });
                if (cancelado) return;
                const video = videoRef.current;
                video.srcObject = flujo;
                await video.play().catch(() => {});
                setListo(true);

                const nativo = await crearLectorNativo();
                if (cancelado) return;
                if (nativo) {
                    const leer = async () => {
                        if (cancelado) return;
                        try {
                            if (video.readyState >= 2) {
                                const [resultado] = await nativo.detect(video);
                                if (resultado?.rawValue) return terminar(resultado.rawValue);
                            }
                        } catch {
                            // Un cuadro ilegible no detiene la lectura.
                        }
                        temporizador = setTimeout(leer, 150);
                    };
                    leer();
                    return;
                }

                const [{ BrowserMultiFormatReader }, { DecodeHintType, BarcodeFormat }] = await Promise.all([
                    import("@zxing/browser"),
                    import("@zxing/library"),
                ]);
                if (cancelado) return;
                const pistas = new Map([
                    [
                        DecodeHintType.POSSIBLE_FORMATS,
                        [
                            BarcodeFormat.EAN_13,
                            BarcodeFormat.EAN_8,
                            BarcodeFormat.UPC_A,
                            BarcodeFormat.UPC_E,
                            BarcodeFormat.CODE_128,
                            BarcodeFormat.CODE_39,
                            BarcodeFormat.ITF,
                            BarcodeFormat.QR_CODE,
                        ],
                    ],
                    [DecodeHintType.TRY_HARDER, true],
                ]);
                const lector = new BrowserMultiFormatReader(pistas, { delayBetweenScanAttempts: 150 });
                controlesZxing = await lector.decodeFromStream(flujo, video, (resultado) => {
                    if (resultado) terminar(resultado.getText());
                });
                if (cancelado) controlesZxing.stop();
            } catch (err) {
                if (!cancelado) setError(mensajeDeError(err));
            }
        };

        iniciar();

        return () => {
            cancelado = true;
            clearTimeout(temporizador);
            controlesZxing?.stop();
            flujo?.getTracks().forEach((pista) => pista.stop());
        };
    }, []);

    const alPresionarFondo = (evento) => {
        if (evento.target === evento.currentTarget) alCerrar();
    };

    return createPortal(
        <div className={styles.fondo} onMouseDown={alPresionarFondo}>
            <section className={styles.ventana} role="dialog" aria-modal="true" aria-label="Escanear código de barras">
                <header className={styles.encabezado}>
                    <h3>
                        <i className="bx bx-barcode-reader" aria-hidden="true" /> Escanear código
                    </h3>
                    <button type="button" className={styles.cerrar} onClick={alCerrar} aria-label="Cerrar">
                        <i className="bx bx-x" aria-hidden="true" />
                    </button>
                </header>

                {error ? (
                    <p className={styles.error} role="alert">
                        {error}
                    </p>
                ) : (
                    <div className={styles.visor}>
                        <video ref={videoRef} className={styles.video} muted playsInline />
                        <div className={styles.guia} aria-hidden="true" />
                        {!listo && <span className={styles.estado}>Abriendo la cámara...</span>}
                    </div>
                )}

                <p className={styles.ayuda}>Centra el código de barras dentro del recuadro.</p>
            </section>
        </div>,
        document.body,
    );
}
