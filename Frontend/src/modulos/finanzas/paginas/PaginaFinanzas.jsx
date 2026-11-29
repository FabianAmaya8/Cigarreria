import { menuFinanzas } from "@/app/menus";
import { MenuTarjetas } from "@/modulos/inicio/componentes/MenuTarjetas";

export default function PaginaFinanzas() {
    return <MenuTarjetas titulo="Finanzas" menu={menuFinanzas} />;
}
