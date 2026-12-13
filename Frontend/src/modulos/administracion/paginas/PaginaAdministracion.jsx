import { menuAdmin } from "@/app/menus";
import { MenuTarjetas } from "@/modulos/inicio/componentes/MenuTarjetas";
import ServidorBackend from "@/modulos/administracion/componentes/ServidorBackend";

/** Panel del administrador (destino al iniciar sesión): usuarios, consumo propio y servidor. */
export default function PaginaAdministracion() {
    return (
        <MenuTarjetas titulo="Administración" menu={menuAdmin}>
            <ServidorBackend />
        </MenuTarjetas>
    );
}
