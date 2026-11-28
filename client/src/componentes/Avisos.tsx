import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

type TipoAviso = 'ok' | 'error' | 'info' | 'listo'

const DURACION: Record<TipoAviso, number> = { ok: 4000, info: 4000, error: 7000, listo: 12000 }
const ESTILO: Record<TipoAviso, string> = {
  ok: 'bg-ok text-white',
  error: 'bg-alerta text-white',
  info: 'bg-tinta text-crema',
  listo: 'bg-ambar text-vino-oscuro text-base font-bold ring-4 ring-ambar/40',
}
interface Aviso {
  id: number
  tipo: TipoAviso
  texto: string
}

const Ctx = createContext<(tipo: TipoAviso, texto: string) => void>(() => {})

export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([])

  const avisar = useCallback((tipo: TipoAviso, texto: string) => {
    const id = Date.now() + Math.random()
    setAvisos((a) => [...a, { id, tipo, texto }])
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), DURACION[tipo])
  }, [])

  return (
    <Ctx.Provider value={avisar}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {avisos.map((a) => (
          <button
            key={a.id}
            onClick={() => setAvisos((lista) => lista.filter((x) => x.id !== a.id))}
            className={`pointer-events-auto max-w-md rounded-xl px-4 py-3 text-left text-sm font-medium shadow-lg animar-entrada ${ESTILO[a.tipo]}`}
            title="Tocar para cerrar"
          >
            {a.texto}
          </button>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export const useAvisos = () => useContext(Ctx)
