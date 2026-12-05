import { menuAdmin } from "@/app/menus";
import { MenuTarjetas } from "@/modulos/inicio/componentes/MenuTarjetas";

/** Panel del administrador (destino al iniciar sesión): usuarios y consumo propio. */
export default function PaginaAdministracion() {
    return <MenuTarjetas titulo="Administración" menu={menuAdmin} />;
}
