// Envoltorios tipados de las funciones RPC de PostgreSQL.
// Si cambia una firma en SQL, se actualiza aquí (ver CLAUDE.md §12).
import { cliente } from './supabase'
import type { MetodoPago, Modalidad } from './tipos'

export type CodigoError =
  | 'STOCK_INSUFICIENTE'
  | 'ACCESO_DENEGADO'
  | 'SIN_CONEXION'
  | 'FUNCION_NO_EXISTE'
  | 'ERROR'

export class ErrorRpc extends Error {
  codigo: CodigoError
  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje)
    this.name = 'ErrorRpc'
    this.codigo = codigo
  }
}

type ErrorCrudo = { message?: string; code?: string; details?: string | null } | null | undefined

/** Traduce el error de PostgREST/red a un código y un mensaje legible en español. */
export function interpretarError(err: ErrorCrudo): ErrorRpc {
  const mensaje = (err?.message ?? '').trim()
  const prefijo = /^(STOCK_INSUFICIENTE|ACCESO_DENEGADO):\s*/.exec(mensaje)
  if (prefijo) {
    return new ErrorRpc(prefijo[1] as CodigoError, mensaje.slice(prefijo[0].length))
  }
  if (err?.code === 'PGRST202') {
    return new ErrorRpc('FUNCION_NO_EXISTE', 'La función no existe en Supabase. ¿Se corrieron todas las migraciones?')
  }
  if (/Failed to fetch|NetworkError|Load failed|fetch failed|network/i.test(mensaje)) {
    return new ErrorRpc('SIN_CONEXION', 'Sin conexión con el servidor. Reintenta en unos segundos.')
  }
  return new ErrorRpc('ERROR', mensaje || 'Error desconocido')
}

async function llamar<T>(nombre: string, params?: Record<string, unknown>): Promise<T> {
  let resultado
  try {
    resultado = await cliente().rpc(nombre, params)
  } catch (e) {
    throw interpretarError({ message: e instanceof Error ? e.message : String(e) })
  }
  if (resultado.error) throw interpretarError(resultado.error)
  return resultado.data as T
}

/**
 * Reintenta solo los fallos de red, reutilizando los mismos parámetros
 * (incluida la idempotency_key): el servidor evita el duplicado.
 */
export async function conReintentos<T>(fn: () => Promise<T>, intentos = 3, esperaMs = 800): Promise<T> {
  let ultimo: unknown
  for (let i = 0; i < intentos; i++) {
    try {
      return await fn()
    } catch (e) {
      ultimo = e
      if (!(e instanceof ErrorRpc) || e.codigo !== 'SIN_CONEXION' || i === intentos - 1) throw e
      await new Promise((r) => setTimeout(r, esperaMs * (i + 1)))
    }
  }
  throw ultimo
}

// ---------------------------------------------------------------------------

export interface ItemPedido {
  producto_id: string
  cantidad: number
}

export type RespuestaPedido =
  | { pedido_id: string; total_bs: number; envases_usados: number; estado_pago: string; duplicado_evitado?: undefined }
  | { pedido_id: string; duplicado_evitado: true }

export function crearPedidoAtomico(p: {
  usuarioId: string
  modalidad: Modalidad
  numeroMesa: string | null
  items: ItemPedido[]
  idempotencyKey: string
}) {
  return conReintentos(() =>
    llamar<RespuestaPedido>('crear_pedido_atomico', {
      p_usuario_id: p.usuarioId,
      p_modalidad: p.modalidad,
      p_numero_mesa: p.modalidad === 'MESA' ? p.numeroMesa : null,
      p_items: p.items,
      p_idempotency_key: p.idempotencyKey,
    }),
  )
}

export function avanzarEstadoComanda(comandaId: string, usuarioId: string) {
  return llamar<{ comanda_id: string; estado_comanda: string; estado_pedido: string }>('avanzar_estado_comanda', {
    p_comanda_id: comandaId,
    p_usuario_id: usuarioId,
  })
}

export function actualizarPrecioInsumo(p: {
  usuarioId: string
  insumoId: string
  proveedorId: string | null
  precioIngresado: number
  esPrecioPorKgOL?: boolean
  observacion?: string
}) {
  return llamar<{ insumo_id: string; precio_unitario_base: number; unidad: string }>('actualizar_precio_insumo', {
    p_usuario_id: p.usuarioId,
    p_insumo_id: p.insumoId,
    p_proveedor_id: p.proveedorId,
    p_precio_ingresado: p.precioIngresado,
    p_es_precio_por_kg_o_l: p.esPrecioPorKgOL ?? true,
    p_observacion: p.observacion ?? 'Actualización de precio de proveedor',
  })
}

export function cobrarPedido(p: { usuarioId: string; pedidoId: string; metodo: MetodoPago; idempotencyKey: string }) {
  return conReintentos(() =>
    llamar<{ pedido_id: string; monto_cobrado_bs?: number; estado_pago?: string; mensaje?: string }>('cobrar_pedido', {
      p_usuario_id: p.usuarioId,
      p_pedido_id: p.pedidoId,
      p_metodo: p.metodo,
      p_idempotency_key: p.idempotencyKey,
    }),
  )
}

export function registrarMerma(p: { usuarioId: string; insumoId: string; cantidad: number; motivo: string }) {
  return llamar<{ merma_id: string; stock_nuevo: number; alerta_stock: boolean }>('registrar_merma', {
    p_usuario_id: p.usuarioId,
    p_insumo_id: p.insumoId,
    p_cantidad: p.cantidad,
    p_motivo: p.motivo,
  })
}

export type AccionCancelacion = 'SOLICITAR' | 'CONVERTIR_PARA_LLEVAR' | 'AUTORIZAR'

export function gestionarCancelacionComanda(p: {
  usuarioId: string
  comandaId: string
  motivo: string
  accion: AccionCancelacion
}) {
  return llamar<{ resultado: string }>('gestionar_cancelacion_comanda', {
    p_usuario_id: p.usuarioId,
    p_comanda_id: p.comandaId,
    p_motivo: p.motivo,
    p_accion: p.accion,
  })
}

export function decidirRecomendacionIA(p: {
  usuarioId: string
  recomendacionId: string
  estado: 'APROBADA' | 'AJUSTADA' | 'DESCARTADA'
  decision: { compras?: { insumo_id: string; cantidad: number }[]; nota?: string }
}) {
  return llamar<{ recomendacion_id: string; estado: string }>('decidir_recomendacion_ia', {
    p_usuario_id: p.usuarioId,
    p_recomendacion_id: p.recomendacionId,
    p_estado: p.estado,
    p_decision_json: p.decision,
  })
}

export function resetDemoOficial() {
  return llamar<{ ok: boolean; mensaje: string }>('reset_demo_oficial')
}

export function verificarPin(usuarioId: string, pin: string) {
  return llamar<boolean>('verificar_pin', { p_usuario_id: usuarioId, p_pin: pin })
}

/** Edge Function `recomendar`: regla tradicional + Vertex AI + respaldo local. */
export async function generarRecomendacion(usuarioId: string) {
  const { data, error } = await cliente().functions.invoke('recomendar', { body: { usuario_id: usuarioId } })
  if (error) throw interpretarError({ message: error.message })
  return data as { recomendacion_id?: string; origen?: string }
}
