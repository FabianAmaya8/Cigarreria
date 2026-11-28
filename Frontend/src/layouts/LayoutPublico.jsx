import { Outlet } from 'react-router-dom';
import Encabezado from '@/layouts/Encabezado';
import PiePagina from '@/layouts/PiePagina';

export default function LayoutPublico() {
    return (
        <>
            <Encabezado />
            <Outlet />
            <PiePagina />
        </>
    );
}