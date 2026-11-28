import { useQuery } from "@tanstack/react-query";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerImagenUsuario } from "@/modulos/perfil/servicios/perfil.servicio";

const CLAVE_SESION_IMAGEN = "imagen";

export default function useImagenPerfil(userId) {
    return useQuery({
        queryKey: llaves.perfil.imagen(userId),
        queryFn: async () => {
            const imagen = await obtenerImagenUsuario(userId);
            if (imagen) sessionStorage.setItem(CLAVE_SESION_IMAGEN, imagen);
            return imagen;
        },
        enabled: !!userId,
        staleTime: 1000 * 60 * 5, // cache válido 5 minutos
        gcTime: 1000 * 60 * 10, // mantiene cache 10 min aunque no se use
    });
}
