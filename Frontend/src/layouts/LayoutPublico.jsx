import { Outlet } from "react-router-dom";
import MarcoAplicacion from "@/layouts/MarcoAplicacion";

export default function LayoutPublico() {
    return (
        <MarcoAplicacion>
            <Outlet />
        </MarcoAplicacion>
    );
}
