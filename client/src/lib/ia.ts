// Contrato entre la Edge Function `recomendar` y el PanelIA.
//
// recomendaciones_ia.regla_tradicional_json:
//   { compras: [{ insumo_id, nombre, unidad, cantidad, costo_estimado_bs }], total_bs }
// recomendaciones_ia.recomendacion_ia_json:
//   { compras: [{ insumo_id, nombre, unidad, cantidad, costo_estimado_bs, justificacion }],
//     total_bs, confianza: 'baja'|'media'|'alta' | 0..100,
//     explicacion: string, advertencias: string[],
//     impacto_precios: [{ producto_id, nombre, precio_actual_bs, margen_actual_pct,
//                         precio_sugerido_bs, margen_con_sugerido_pct, comentario }] }
//
// La IA nunca ejecuta: el admin aprueba/ajusta/descarta con decidir_recomendacion_ia.
import type { CompraSugerida, InsumoContexto } from './tipos'

export interface ImpactoPrecio {
  producto_id: string
  nombre: string
  precio_actual_bs: number
  margen_actual_pct: number
  precio_sugerido_bs: number
  margen_con_sugerido_pct: number
  comentario?: string
}

export type NivelConfianza = 'baja' | 'media' | 'alta'

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Lee la lista de compras de un JSON de recomendación, descartando filas mal formadas. */
export function leerCompras(json: unknown): CompraSugerida[] {
  if (!esObjeto(json) || !Array.isArray(json.compras)) return []
  return json.compras.flatMap((c): CompraSugerida[] => {
    if (!esObjeto(c) || typeof c.insumo_id !== 'string') return []
    const cantidad = Number(c.cantidad)
    if (!Number.isFinite(cantidad)) return []
    return [
      {
        insumo_id: c.insumo_id,
        cantidad,
        costo_estimado_bs: c.costo_estimado_bs === undefined ? undefined : Number(c.costo_estimado_bs),
        nombre: typeof c.nombre === 'string' ? c.nombre : undefined,
        unidad: typeof c.unidad === 'string' ? c.unidad : undefined,
        justificacion: typeof c.justificacion === 'string' ? c.justificacion : undefined,
      },
    ]
  })
}

export function leerImpactos(json: unknown): ImpactoPrecio[] {
  if (!esObjeto(json) || !Array.isArray(json.impacto_precios)) return []
  return json.impacto_precios.filter((x): x is ImpactoPrecio => esObjeto(x) && typeof x.producto_id === 'string')
}

export function leerTexto(json: unknown, campo: string): string | null {
  return esObjeto(json) && typeof json[campo] === 'string' ? (json[campo] as string) : null
}

export function leerLista(json: unknown, campo: string): string[] {
  return esObjeto(json) && Array.isArray(json[campo]) ? (json[campo] as unknown[]).filter((x): x is string => typeof x === 'string') : []
}

export function leerTotal(json: unknown): number | null {
  if (!esObjeto(json) || json.total_bs === undefined || json.total_bs === null) return null
  const n = Number(json.total_bs)
  return Number.isFinite(n) ? n : null
}

/** Acepta 'alta' | 'media' | 'baja' o un porcentaje 0–100. Por defecto 'baja' (historial corto). */
export function normalizarConfianza(v: unknown): NivelConfianza {
  if (v === 'alta' || v === 'media' || v === 'baja') return v
  if (v === null || v === undefined || v === '') return 'baja'
  const n = Number(v)
  if (!Number.isFinite(n)) return 'baja'
  const pct = n <= 1 ? n * 100 : n
  return pct >= 75 ? 'alta' : pct >= 50 ? 'media' : 'baja'
}

/** Límite de cordura: nunca más de 3 veces el stock de referencia del insumo. */
export const FACTOR_MAXIMO = 3

export type Validacion = { ok: true } | { ok: false; motivo: string }

export function validarCompra(c: Pick<CompraSugerida, 'insumo_id' | 'cantidad'>, insumo: InsumoContexto | undefined): Validacion {
  if (!insumo) return { ok: false, motivo: 'Insumo desconocido' }
  if (!Number.isFinite(c.cantidad) || c.cantidad < 0) return { ok: false, motivo: 'Cantidad inválida' }
  const maximo = Number(insumo.stock_inicial_ref) * FACTOR_MAXIMO
  if (c.cantidad > maximo) return { ok: false, motivo: `Supera el límite (${maximo} ${insumo.unidad})` }
  if (insumo.unidad === 'unid' && !Number.isInteger(c.cantidad)) return { ok: false, motivo: 'Debe ser un número entero' }
  return { ok: true }
}

/**
 * Arma la decisión del admin. Si cambió alguna cantidad → AJUSTADA; si no → APROBADA.
 * Las filas en 0 no se envían (no generan orden de compra).
 */
export function armarDecision(
  originales: CompraSugerida[],
  editadas: Record<string, number>,
): { estado: 'APROBADA' | 'AJUSTADA'; compras: { insumo_id: string; cantidad: number }[] } {
  let ajustada = false
  const compras = originales.flatMap((c) => {
    const cantidad = editadas[c.insumo_id] ?? c.cantidad
    if (cantidad !== c.cantidad) ajustada = true
    return cantidad > 0 ? [{ insumo_id: c.insumo_id, cantidad }] : []
  })
  return { estado: ajustada ? 'AJUSTADA' : 'APROBADA', compras }
}

/** Compras de la regla tradicional calculadas por la vista v_contexto_ia_insumos. */
export function comprasReglaDesdeVista(insumos: InsumoContexto[]): CompraSugerida[] {
  return insumos
    .filter((i) => Number(i.compra_regla_tradicional) > 0)
    .map((i) => ({
      insumo_id: i.insumo_id,
      nombre: i.nombre,
      unidad: i.unidad,
      cantidad: Number(i.compra_regla_tradicional),
      costo_estimado_bs: Number(i.costo_regla_tradicional_bs),
    }))
}
