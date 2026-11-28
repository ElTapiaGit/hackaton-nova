import { useRef, useState } from 'react'
import { sonarAviso } from '../lib/realtime'

/**
 * Estado del sonido de avisos. El navegador solo permite audio después de un
 * toque del usuario, por eso se activa con un botón (que suena al activarlo).
 * `sonidoRef` sirve dentro de callbacks de Realtime sin volver a suscribirse.
 */
export function useSonido() {
  const [activo, setActivo] = useState(false)
  const sonidoRef = useRef(false)
  sonidoRef.current = activo

  function alternar() {
    const nuevo = !activo
    setActivo(nuevo)
    if (nuevo) sonarAviso()
  }

  return { activo, alternar, sonidoRef }
}

export function BotonSonido({ activo, alternar }: { activo: boolean; alternar: () => void }) {
  return (
    <button
      onClick={alternar}
      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${activo ? 'bg-white/15 text-crema' : 'bg-ambar text-vino-oscuro'}`}
    >
      {activo ? '🔔 Sonido activo' : '🔕 Activar sonido'}
    </button>
  )
}
