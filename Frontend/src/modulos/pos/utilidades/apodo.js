import Swal from "sweetalert2";

/**
 * Pide el apodo de una mesa. Devuelve el texto (vacío = quitar) o null si se cancela.
 */
export async function pedirApodo(idMesa, apodoActual) {
    const { isConfirmed, value } = await Swal.fire({
        title: `Apodo de la mesa ${idMesa}`,
        text: "Un nombre para reconocerla mientras está abierta (p. ej. Don Pedro, Terraza). Se borra al cerrar la mesa.",
        input: "text",
        inputValue: apodoActual || "",
        inputPlaceholder: "Sin apodo",
        inputAttributes: { maxlength: "40", autocapitalize: "sentences" },
        showCancelButton: true,
        confirmButtonText: "Guardar",
        cancelButtonText: "Cancelar",
    });
    if (!isConfirmed) return null;
    return (value || "").trim();
}
