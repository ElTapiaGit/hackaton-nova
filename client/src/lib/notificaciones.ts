// Detección de eventos de Realtime que merecen un aviso (sin React, para testear).
import type { Area, Modalidad } from './tipos'

export interface ComandaLista {
  id: string
  pedido_id: string
  area_destino: Area
  modalidad: Modalidad
  numero_mesa: string | null
}

interface EventoRealtime {
  eventType: string
  new: Record<string, unknown> | null | undefined
  old: Record<string, unknown> | null | undefined
}

/**
 * Devuelve la comanda si el evento es su paso a «Listo».
 * `old` solo trae la clave primaria salvo REPLICA IDENTITY FULL, así que se
 * descarta únicamente cuando sabemos que ya estaba en Listo.
 */
export function comandaRecienLista(e: EventoRealtime): ComandaLista | null {
  if (e.eventType !== 'UPDATE' || !e.new) return null
  const n = e.new
  if (n.estado !== 'Listo' || typeof n.id !== 'string' || typeof n.pedido_id !== 'string') return null
  if (e.old && e.old.estado === 'Listo') return null
  return {
    id: n.id,
    pedido_id: n.pedido_id,
    area_destino: n.area_destino as Area,
    modalidad: n.modalidad as Modalidad,
    numero_mesa: (n.numero_mesa as string | null) ?? null,
  }
}

/** Vibración corta en tablets/celulares que la soportan (Android). */
export function vibrar() {
  try {
    navigator.vibrate?.([180, 80, 180])
  } catch {
    /* sin vibración */
  }
}
