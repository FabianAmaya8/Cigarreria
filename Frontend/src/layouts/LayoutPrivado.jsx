import { AnimatePresence, motion } from "framer-motion";
import { useLocation } from "react-router-dom";
import RutaPrivada from "@/modulos/autenticacion/componentes/RutaPrivada";
import Encabezado from '@/layouts/Encabezado';
import PiePagina from '@/layouts/PiePagina';
import { Outlet } from "react-router-dom";
import "@/estilos/Transiciones.scss";
import { BotonVolver } from "@/compartido/componentes/BotonVolver";

export default function LayoutPrivado({ requiredRole }) {
    const location = useLocation();

    if (location.pathname.toLowerCase() === "/pos") {
        return (
            <RutaPrivada requiredRole={requiredRole} >
                <Outlet key={location.pathname} />
            </RutaPrivada>
        )
    }

    return (
        <RutaPrivada requiredRole={requiredRole}>
            <Encabezado />
            <BotonVolver />

            <Outlet key={location.pathname} />

            {/* Capa flotante que anima cada cambio de ruta */}
            <AnimatePresence mode="wait">
                <motion.div
                    key={location.pathname}
                    className="transition-overlay"
                    initial={{ opacity: 1 }}
                    animate={{ opacity: 0 }}
                    exit={{ opacity: 1 }}
                    transition={{ duration: 0.3, ease: "easeInOut" }}
                />
            </AnimatePresence>
            <PiePagina />
        </RutaPrivada>
    );
}
