import { useEffect, useRef, useState } from 'react'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type EstadoConexion = 'conectando' | 'conectado' | 'desconectado'

export interface FiltroTabla {
  table: string
  /** Filtro de Realtime, p. ej. 'area_destino=eq.Cocina' */
  filter?: string
}

type Payload = RealtimePostgresChangesPayload<Record<string, unknown>>

/**
 * Se suscribe a cambios de varias tablas en un solo canal.
 *
 * Estrategia: ante cualquier evento se vuelve a pedir el estado completo
 * (`recargar`), y también al (re)conectar, porque los eventos ocurridos
 * mientras se estuvo sin conexión se pierden.
 */
export function useRealtime(
  nombreCanal: string,
  filtros: FiltroTabla[],
  recargar: () => void,
  alEvento?: (payload: Payload) => void,
): EstadoConexion {
  const [estado, setEstado] = useState<EstadoConexion>('conectando')
  const recargarRef = useRef(recargar)
  const alEventoRef = useRef(alEvento)
  recargarRef.current = recargar
  alEventoRef.current = alEvento

  const clave = JSON.stringify(filtros)

  useEffect(() => {
    if (!supabase) {
      setEstado('desconectado')
      return
    }
    const sb = supabase
    // Al desmontar, el canal viejo avisa CLOSED tarde; sin esta bandera pisaría
    // el estado del canal nuevo y mostraría "Sin conexión" estando conectado.
    let vigente = true
    let temporizador: ReturnType<typeof setTimeout> | undefined
    const recargarPronto = () => {
      clearTimeout(temporizador)
      temporizador = setTimeout(() => recargarRef.current(), 120)
    }

    const canal = sb.channel(`${nombreCanal}-${Math.random().toString(36).slice(2, 8)}`)
    for (const f of JSON.parse(clave) as FiltroTabla[]) {
      canal.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: f.table, ...(f.filter ? { filter: f.filter } : {}) },
        (payload: Payload) => {
          alEventoRef.current?.(payload)
          recargarPronto()
        },
      )
    }

    canal.subscribe((status) => {
      if (!vigente) return
      if (status === 'SUBSCRIBED') {
        setEstado('conectado')
        recargarRef.current() // estado completo al conectar / reconectar
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        setEstado('desconectado')
      }
    })

    const alVolver = () => recargarRef.current()
    const alPerder = () => setEstado('desconectado')
    window.addEventListener('online', alVolver)
    window.addEventListener('offline', alPerder)

    return () => {
      vigente = false
      clearTimeout(temporizador)
      window.removeEventListener('online', alVolver)
      window.removeEventListener('offline', alPerder)
      sb.removeChannel(canal)
    }
  }, [nombreCanal, clave])

  return estado
}

/** Pitido corto con WebAudio (sin archivos de audio) para avisar una comanda nueva. */
export function sonarAviso() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    const tonos = [880, 1175]
    tonos.forEach((frecuencia, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = frecuencia
      const t = ctx.currentTime + i * 0.18
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.17)
    })
    setTimeout(() => ctx.close(), 600)
  } catch {
    // Sin audio disponible: se ignora.
  }
}
