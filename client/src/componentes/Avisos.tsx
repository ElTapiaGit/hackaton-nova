import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

type TipoAviso = 'ok' | 'error' | 'info'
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
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), tipo === 'error' ? 7000 : 4000)
  }, [])

  return (
    <Ctx.Provider value={avisar}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {avisos.map((a) => (
          <div
            key={a.id}
            className={`pointer-events-auto max-w-md rounded-xl px-4 py-3 text-sm font-medium shadow-lg animar-entrada ${
              a.tipo === 'ok' ? 'bg-ok text-white' : a.tipo === 'error' ? 'bg-alerta text-white' : 'bg-tinta text-crema'
            }`}
          >
            {a.texto}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export const useAvisos = () => useContext(Ctx)
