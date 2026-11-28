import type { ReactNode } from 'react'
import type { EstadoConexion } from '../lib/realtime'
import { NOMBRE_ROL, useSesion } from '../lib/sesion'

export function IndicadorConexion({ estado }: { estado: EstadoConexion }) {
  const conf = {
    conectado: { punto: 'bg-ok', texto: 'Conectado' },
    conectando: { punto: 'bg-ambar animate-pulse', texto: 'Conectando…' },
    desconectado: { punto: 'bg-alerta animate-pulse', texto: 'Sin conexión' },
  }[estado]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        estado === 'desconectado' ? 'bg-alerta text-white' : 'bg-white/10 text-crema'
      }`}
      role="status"
    >
      <span className={`h-2 w-2 rounded-full ${conf.punto}`} />
      {conf.texto}
    </span>
  )
}

export function Encabezado({ conexion, children }: { conexion: EstadoConexion; children?: ReactNode }) {
  const { usuario, salir } = useSesion()
  return (
    <header className="sticky top-0 z-30 bg-vino text-crema">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <div className="leading-tight">
            <div className="text-sm font-bold">Silpanchería El Valle</div>
            {usuario && (
              <div className="text-xs text-crema/70">
                {usuario.nombre.replace(/\s*\(.*\)$/, '')} · {NOMBRE_ROL[usuario.rol]}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-1 items-center justify-end gap-2">
          {children}
          <IndicadorConexion estado={conexion} />
          <button onClick={salir} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-crema/80 hover:bg-white/10">
            Cambiar perfil
          </button>
        </div>
      </div>
    </header>
  )
}
