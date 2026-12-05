import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import styles from "@/modulos/inicio/estilos/Inicio.module.scss";
import { llaves } from "@/compartido/servicios/llavesConsulta";
import { obtenerTurnoActual } from "@/modulos/cierre-dia/servicios/cierre-dia.servicio";
import useProductos from "@/modulos/inventario/hooks/useProductos";
import useListaDeudas from "@/modulos/deudas/hooks/useListaDeudas";
import useDeudasUsuario from "@/modulos/deudas/hooks/useDeudasUsuario";
import { formatMoney } from "@/compartido/utilidades/formato";

function Cifra({ ruta, icono, titulo, valor, detalle, alerta = false }) {
    return (
        <Link to={ruta} className={`${styles.resumenCifra} ${alerta ? styles.resumenAlerta : ""}`}>
            <i className={icono} aria-hidden="true" />
            <span>{titulo}</span>
            <strong>{valor}</strong>
            {detalle && <small>{detalle}</small>}
        </Link>
    );
}

const sumaSaldos = (deudas = []) => deudas.reduce((suma, d) => suma + Number(d.saldo || 0), 0);

/** Resumen del personal (decisión G2): turno en curso, bajo mínimo y deudas pendientes. */
function ResumenPersonal() {
    const turno = useQuery({ queryKey: [...llaves.cierreDia.todos, "turno-actual"], queryFn: obtenerTurnoActual, staleTime: 1000 * 30 });
    const { productos } = useProductos();
    const { data: deudas = [] } = useListaDeudas();

    const bajoMinimo = productos.filter((p) => p.activo && p.bajo_minimo).length;
    const siguienteTurno = turno.data?.turno_ultimo_cierre === "manana" ? "noche" : "mañana";

    return (
        <section className={styles.resumen} aria-label="Resumen">
            <Cifra
                ruta="/finanzas/cierre-dia"
                icono="bx bx-archive"
                titulo="Ventas del turno"
                valor={turno.isLoading ? "…" : formatMoney(turno.data?.total_ventas)}
                detalle={turno.data ? `Abonos ${formatMoney(turno.data.total_abonos)} · próximo cierre: ${siguienteTurno}` : turno.error ? "No disponible" : undefined}
            />
            <Cifra
                ruta="/inventario/almacenes"
                icono="bx bx-error"
                titulo="Productos bajo mínimo"
                valor={bajoMinimo}
                alerta={bajoMinimo > 0}
            />
            <Cifra
                ruta="/deudas/lista"
                icono="bx bx-money"
                titulo="Deudas pendientes"
                valor={deudas.length}
                detalle={`Saldo ${formatMoney(sumaSaldos(deudas))}`}
            />
        </section>
    );
}

/** Resumen del cliente: su saldo pendiente. */
function ResumenCliente({ idUsuario }) {
    const { data: deudas = [] } = useDeudasUsuario(idUsuario);
    return (
        <section className={styles.resumen} aria-label="Resumen">
            <Cifra
                ruta="/deudas"
                icono="bx bx-money"
                titulo="Tu saldo pendiente"
                valor={formatMoney(sumaSaldos(deudas))}
                detalle={`${deudas.length} deuda(s) pendiente(s)`}
                alerta={deudas.length > 0}
            />
        </section>
    );
}

export default function ResumenInicio({ usuario }) {
    if (!usuario) return null;
    return usuario.rol === 3 ? <ResumenCliente idUsuario={usuario.id} /> : <ResumenPersonal />;
}
