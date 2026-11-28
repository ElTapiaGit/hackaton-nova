import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { ProveedorSesion } from './lib/sesion'
import { ProveedorAvisos } from './componentes/Avisos'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProveedorSesion>
      <ProveedorAvisos>
        <App />
      </ProveedorAvisos>
    </ProveedorSesion>
  </StrictMode>,
)
