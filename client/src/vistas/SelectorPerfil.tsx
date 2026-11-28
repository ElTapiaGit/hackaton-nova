import { useEffect, useState } from 'react'
import { cliente } from '../lib/supabase'
import { verificarPin, ErrorRpc } from '../lib/rpc'
import { NOMBRE_ROL, useSesion } from '../lib/sesion'
import type { Rol, Usuario } from '../lib/tipos'
import { Boton } from '../componentes/ui'

const ICONO: Record<Rol, string> = { mesero: '🧾', cajera: '💵', cocina: '🍳', barra: '🥤', admin: '📊' }
const ORDEN: Rol[] = ['mesero', 'cajera', 'cocina', 'barra', 'admin']

export default function SelectorPerfil() {
  const { entrar } = useSesion()
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [error, setError] = useState<string | null>(null)
  const [elegido, setElegido] = useState<Usuario | null>(null)
  const [pin, setPin] = useState('')
  const [verificando, setVerificando] = useState(false)

  useEffect(() => {
    // select('*') falla: la columna pin está oculta para la clave pública.
    cliente()
      .from('usuarios')
      .select('id, nombre, rol')
      .then(({ data, error }) => {
        if (error) setError(error.message)
        else setUsuarios(((data ?? []) as Usuario[]).sort((a, b) => ORDEN.indexOf(a.rol) - ORDEN.indexOf(b.rol)))
      })
  }, [])

  async function comprobar(valor: string) {
    if (!elegido) return
    setVerificando(true)
    setError(null)
    try {
      const ok = await verificarPin(elegido.id, valor)
      if (ok) entrar(elegido)
      else {
        setError('PIN incorrecto')
        setPin('')
      }
    } catch (e) {
      setError(e instanceof ErrorRpc ? e.message : String(e))
      setPin('')
    } finally {
      setVerificando(false)
    }
  }

  function tecla(d: string) {
    if (verificando) return
    const nuevo = (pin + d).slice(0, 4)
    setPin(nuevo)
    if (nuevo.length === 4) void comprobar(nuevo)
  }

  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-vino px-4 py-10 text-crema">
      <img src="/favicon.svg" alt="" className="mb-3 h-14 w-14" />
      <h1 className="text-2xl font-bold">Silpanchería El Valle</h1>
      <p className="mb-8 text-sm text-crema/70">Elige tu perfil para este dispositivo</p>

      {!elegido ? (
        <div className="grid w-full max-w-2xl grid-cols-2 gap-3 sm:grid-cols-3">
          {usuarios.map((u) => (
            <button
              key={u.id}
              onClick={() => {
                setElegido(u)
                setPin('')
                setError(null)
              }}
              className="flex flex-col items-center gap-1 rounded-2xl bg-white/10 p-5 transition hover:bg-white/20 active:scale-[0.98]"
            >
              <span className="text-3xl">{ICONO[u.rol]}</span>
              <span className="font-semibold">{u.nombre.replace(/\s*\(.*\)$/, '')}</span>
              <span className="text-xs text-crema/70">{NOMBRE_ROL[u.rol]}</span>
            </button>
          ))}
          {usuarios.length === 0 && !error && <p className="col-span-full text-center text-crema/70">Cargando perfiles…</p>}
        </div>
      ) : (
        <div className="w-full max-w-xs">
          <div className="mb-4 text-center">
            <div className="text-3xl">{ICONO[elegido.rol]}</div>
            <div className="font-semibold">{elegido.nombre}</div>
          </div>
          <div className="mb-5 flex justify-center gap-3" aria-label="PIN">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`h-4 w-4 rounded-full border-2 border-crema ${i < pin.length ? 'bg-crema' : ''}`} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button key={d} onClick={() => tecla(d)} className="h-16 rounded-2xl bg-white/10 text-2xl font-semibold hover:bg-white/20 active:scale-95">
                {d}
              </button>
            ))}
            <button onClick={() => setElegido(null)} className="h-16 rounded-2xl text-sm text-crema/70 hover:bg-white/10">
              Volver
            </button>
            <button onClick={() => tecla('0')} className="h-16 rounded-2xl bg-white/10 text-2xl font-semibold hover:bg-white/20 active:scale-95">
              0
            </button>
            <button onClick={() => setPin(pin.slice(0, -1))} className="h-16 rounded-2xl text-xl text-crema/70 hover:bg-white/10" aria-label="Borrar">
              ⌫
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-6 rounded-lg bg-alerta px-3 py-2 text-sm font-medium text-white">{error}</p>}
    </div>
  )
}

export function PantallaSinConfig() {
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="max-w-md rounded-2xl border border-linea bg-white p-6">
        <h1 className="mb-2 text-xl font-bold text-vino">Falta configurar Supabase</h1>
        <p className="mb-4 text-sm text-gris">
          Copia <code>.env.example</code> a <code>.env</code> en la raíz del repositorio y completa{' '}
          <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code>. Luego reinicia <code>npm run dev</code>.
        </p>
        <Boton onClick={() => location.reload()}>Reintentar</Boton>
      </div>
    </div>
  )
}
