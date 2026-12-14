import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';

// Estilos propios
import '@/estilos/Global.Oscuro.scss';
import '@/estilos/Global.Claro.scss';
import '@/estilos/Global.css';

// Estilos librerias 
import 'boxicons/css/boxicons.min.css';
import 'ldrs/react/Hourglass.css'

import router from '@/app/router.jsx';
import { ProveedorSesion } from '@/modulos/autenticacion/contexto/ContextoSesion.jsx';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ContextoTema } from '@/compartido/contextos/ContextoTema.jsx';
import CambioContrasenaObligatorio from '@/modulos/autenticacion/componentes/CambioContrasenaObligatorio.jsx';
import GestorActualizaciones from '@/modulos/actualizaciones/componentes/GestorActualizaciones.jsx';
import { ProveedorPersistencia } from '@/compartido/contextos/ProveedorPersistencia.jsx';
import { GC_POR_DEFECTO } from '@/compartido/servicios/persistenciaConsultas';
import { iniciarEstadoConexion } from '@/compartido/servicios/estadoConexion';
import AvisoSinConexion from '@/compartido/componentes/AvisoSinConexion.jsx';
import SincronizacionTiempoReal from '@/compartido/componentes/SincronizacionTiempoReal.jsx';
import GestorColaOperaciones from '@/compartido/componentes/GestorColaOperaciones.jsx';

// Conexión real con el servidor para React Query (PLAN_OFFLINE.md, A3).
iniciarEstadoConexion();

const queryClient = new QueryClient({
  defaultOptions: {
    // En la app instalada la caché dura lo mismo que la información guardada (PLAN_OFFLINE.md, A2).
    queries: GC_POR_DEFECTO ? { gcTime: GC_POR_DEFECTO } : {},
    // Sin conexión, una mutación falla de inmediato en lugar de quedar en pausa y enviarse sola
    // más tarde (React Query las reanuda al volver la red): ninguna escritura se envía sin control.
    mutations: { networkMode: 'always' },
  },
})

/**
 * Orden de providers (de fuera hacia dentro):
 *   QueryProvider   → cliente react-query global
 *   ContextoTema   → Tema oscuro/claro/sistema
 *   ProveedorSesion    → proveedor de autenticacion
 *   ProveedorPersistencia → información guardada en el dispositivo (solo Tauri)
 *   RouterProvider → proveedor de rutas
 */

function ProvidersWrap({ children }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ContextoTema>
        <ProveedorSesion>
          <ProveedorPersistencia>
            {children}
          </ProveedorPersistencia>
          {/* Pantalla bloqueante de cambio de contraseña (decisión E4) */}
          <CambioContrasenaObligatorio />
          {/* Actualizaciones de la app instalada (solo Tauri; PLAN_TAURI.md Fase 7) */}
          <GestorActualizaciones />
          {/* Aviso de «sin conexión» en todas las pantallas (PLAN_OFFLINE.md, A3) */}
          <AvisoSinConexion />
          {/* Cambios de otros dispositivos en tiempo real (PLAN_OFFLINE.md, A4) */}
          <SincronizacionTiempoReal />
          {/* Envío de las operaciones hechas sin conexión (PLAN_OFFLINE.md, B2) */}
          <GestorColaOperaciones />
        </ProveedorSesion>
      </ContextoTema>
    </QueryClientProvider>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ProvidersWrap>
      <RouterProvider router={router} />
    </ProvidersWrap>
  </StrictMode>,
)
