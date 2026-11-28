import { supabaseConfigurado } from './lib/supabase'
import { useSesion } from './lib/sesion'
import SelectorPerfil, { PantallaSinConfig } from './vistas/SelectorPerfil'
import Mesero from './vistas/Mesero'
import VistaArea from './vistas/VistaArea'
import Admin from './vistas/Admin'

export default function App() {
  const { usuario } = useSesion()

  if (!supabaseConfigurado) return <PantallaSinConfig />
  if (!usuario) return <SelectorPerfil />

  switch (usuario.rol) {
    case 'mesero':
    case 'cajera':
      return <Mesero />
    case 'cocina':
      return <VistaArea area="Cocina" />
    case 'barra':
      return <VistaArea area="Barra" />
    case 'admin':
      return <Admin />
  }
}
