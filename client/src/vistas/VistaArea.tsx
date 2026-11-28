import { useCallback, useEffect, useRef, useState } from 'react'
import { cliente } from '../lib/supabase'
import { sonarAviso, useRealtime } from '../lib/realtime'
import { avanzarEstadoComanda, ErrorRpc } from '../lib/rpc'
import { useUsuario } from '../lib/sesion'
import type { Area, Comanda, EstadoComanda } from '../lib/tipos'
import { Encabezado } from '../componentes/Encabezado'
import { useAvisos } from '../componentes/Avisos'
import { TarjetaComanda } from '../componentes/TarjetaComanda'
import { Vacio } from '../componentes/ui'

const COLUMNAS: { titulo: string; estados: EstadoComanda[] }[] = [
  { titulo: 'Pendiente', estados: ['Pendiente'] },
  { titulo: 'En preparación', estados: ['En preparación', 'Cancelacion_Solicitada'] },
  { titulo: 'Listo', estados: ['Listo'] },
]
const VISIBLES: EstadoComanda[] = ['Pendiente', 'En preparación', 'Cancelacion_Solicitada', 'Listo']

/** Cocina (platos) y Barra (bebidas): mismo tablero, filtrado por área. */
export default function VistaArea({ area }: { area: Area }) {
  const usuario = useUsuario()
  const avisar = useAvisos()
  const [comandas, setComandas] = useState<Comanda[]>([])
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [nuevas, setNuevas] = useState<Set<string>>(new Set())
  const [sonido, setSonido] = useState(false)
  const [ahora, setAhora] = useState(Date.now())
  const sonidoRef = useRef(sonido)
  sonidoRef.current = sonido

  const cargar = useCallback(async () => {
    const { data, error } = await cliente()
      .from('comandas')
      .select('*')
      .eq('area_destino', area)
      .in('estado', VISIBLES)
      .order('created_at', { ascending: true })
    if (!error) setComandas(data as Comanda[])
  }, [area])

  useEffect(() => {
    void cargar()
  }, [cargar])

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])

  const conexion = useRealtime(`area-${area}`, [{ table: 'comandas', filter: `area_destino=eq.${area}` }], cargar, (payload) => {
    if (payload.eventType !== 'INSERT') return
    const id = (payload.new as { id?: string }).id
    if (id) {
      setNuevas((s) => new Set(s).add(id))
      setTimeout(() => setNuevas((s) => {
        const c = new Set(s)
        c.delete(id)
        return c
      }), 4000)
    }
    if (sonidoRef.current) sonarAviso()
  })

  async function avanzar(c: Comanda) {
    setOcupado(c.id)
    try {
      await avanzarEstadoComanda(c.id, usuario.id)
      await cargar()
    } catch (e) {
      avisar('error', e instanceof ErrorRpc ? e.message : String(e))
    } finally {
      setOcupado(null)
    }
  }

  const pendientes = comandas.filter((c) => c.estado === 'Pendiente').length

  return (
    <div className="min-h-full bg-hueso">
      <Encabezado conexion={conexion}>
        <button
          onClick={() => {
            const activar = !sonido
            setSonido(activar)
            if (activar) sonarAviso() // el navegador exige un toque para habilitar el audio
          }}
          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${sonido ? 'bg-white/15 text-crema' : 'bg-ambar text-vino-oscuro'}`}
        >
          {sonido ? '🔔 Sonido activo' : '🔕 Activar sonido'}
        </button>
      </Encabezado>

      <main className="mx-auto max-w-7xl px-4 py-4">
        <div className="mb-4 flex items-baseline justify-between">
          <h1 className="text-2xl font-extrabold text-vino">
            {area === 'Cocina' ? '🍳 Cocina · Platos' : '🥤 Barra · Bebidas'}
          </h1>
          <span className="text-sm text-gris">{pendientes} pendiente(s)</span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {COLUMNAS.map((col) => {
            const lista = comandas.filter((c) => col.estados.includes(c.estado))
            return (
              <section key={col.titulo} className="min-w-0">
                <h2 className="mb-2 flex items-center justify-between text-sm font-bold uppercase tracking-wide text-gris">
                  {col.titulo}
                  <span className="num rounded-full bg-white px-2 py-0.5 text-xs">{lista.length}</span>
                </h2>
                <div className="space-y-3">
                  {lista.map((c) => (
                    <TarjetaComanda key={c.id} comanda={c} ahora={ahora} ocupado={ocupado === c.id} nueva={nuevas.has(c.id)} onAvanzar={() => void avanzar(c)} />
                  ))}
                  {lista.length === 0 && <Vacio>Sin comandas</Vacio>}
                </div>
              </section>
            )
          })}
        </div>
      </main>
    </div>
  )
}
