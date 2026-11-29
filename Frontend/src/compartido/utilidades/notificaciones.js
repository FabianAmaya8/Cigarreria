import Swal from "sweetalert2";

/**
 * Mensajes de la app (decisión G5):
 *  - `notificar`: aviso breve tipo toast para éxitos o avisos que no interrumpen.
 *  - `confirmar`: confirmación antes de acciones importantes o irreversibles.
 *  - `errorGrave`: errores que el usuario debe leer.
 * Reemplazan `alert()` y `window.confirm`.
 */
const Toast = Swal.mixin({
    toast: true,
    position: "top-end",
    showConfirmButton: false,
    timer: 2500,
    timerProgressBar: true,
});

export function notificar(titulo, icono = "success", texto) {
    return Toast.fire({ icon: icono, title: titulo, text: texto });
}

/** Devuelve true si el usuario confirma. */
export async function confirmar({
    titulo,
    texto,
    html,
    icono = "warning",
    textoConfirmar = "Sí, continuar",
    textoCancelar = "Cancelar",
    peligroso = false,
} = {}) {
    const resultado = await Swal.fire({
        icon: icono,
        title: titulo,
        text: html ? undefined : texto,
        html,
        showCancelButton: true,
        confirmButtonText: textoConfirmar,
        cancelButtonText: textoCancelar,
        reverseButtons: true,
        focusCancel: peligroso,
        confirmButtonColor: peligroso ? "var(--danger)" : undefined,
    });
    return resultado.isConfirmed;
}

export function errorGrave(titulo, error) {
    const texto = typeof error === "string" ? error : error?.message || "Ocurrió un error inesperado.";
    return Swal.fire({ icon: "error", title: titulo, text: texto });
}
