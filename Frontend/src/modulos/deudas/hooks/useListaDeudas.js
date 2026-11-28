import { useQuery } from "@tanstack/react-query";
import { urlBase } from "@/compartido/servicios/urlBase";

async function fetchListaDeudas() {
    const endpoint = `/api/deudas/`;
    const urlFetch = await urlBase(endpoint);
    const token = localStorage.getItem("token");
    const res = await fetch(urlFetch, {
        headers: {
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json",
        },
    });
    if (!res.ok) throw new Error("Error en la respuesta");
    const data = await res.json();
    return data;
}

export default function useListaDeudas() {
    return useQuery({
        queryKey: ["ListaDeudas"], 
        queryFn: () => fetchListaDeudas(),
        staleTime: 1000 * 60 * 5,
        cacheTime: 1000 * 60 * 10,
    });
}
