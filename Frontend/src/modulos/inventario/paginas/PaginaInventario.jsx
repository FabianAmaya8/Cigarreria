import { menuInventario } from "@/app/menus";
import { MenuTarjetas } from "@/modulos/inicio/componentes/MenuTarjetas";

export default function PaginaInventario() {
    return <MenuTarjetas titulo="Gestión de Inventario" menu={menuInventario} />;
}
