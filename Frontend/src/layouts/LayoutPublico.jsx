import { Outlet } from 'react-router-dom';
import Encabezado from './Encabezado';
import PiePagina from './PiePagina';

export default function LayoutPublico() {
    return (
        <>
            <Encabezado />
            <Outlet />
            <PiePagina />
        </>
    );
}