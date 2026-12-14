import useSincronizacion from "@/compartido/hooks/useSincronizacion";

/** Monta la actualización en tiempo real (PLAN_OFFLINE.md, fase A4). No dibuja nada. */
export default function SincronizacionTiempoReal() {
    useSincronizacion();
    return null;
}
