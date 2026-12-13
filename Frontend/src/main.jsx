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

const queryClient = new QueryClient()

/**
 * Orden de providers (de fuera hacia dentro):
 *   QueryProvider   → cliente react-query global
 *   ContextoTema   → Tema oscuro/claro/sistema
 *   ProveedorSesion    → proveedor de autenticacion
 *   RouterProvider → proveedor de rutas
 */

function ProvidersWrap({ children }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ContextoTema>
        <ProveedorSesion>
          {children}
          {/* Pantalla bloqueante de cambio de contraseña (decisión E4) */}
          <CambioContrasenaObligatorio />
          {/* Actualizaciones de la app instalada (solo Tauri; PLAN_TAURI.md Fase 7) */}
          <GestorActualizaciones />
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
