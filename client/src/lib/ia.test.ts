import { describe, expect, it } from 'vitest'
import { armarDecision, comprasReglaDesdeVista, leerCompras, normalizarConfianza, validarCompra } from './ia'
import type { InsumoContexto } from './tipos'

const insumo = (id: string, unidad: InsumoContexto['unidad'], stock: number, minimo: number, inicial: number, extra: Partial<InsumoContexto> = {}): InsumoContexto => ({
  insumo_id: id,
  nombre: id,
  unidad,
  proveedor: null,
  costo_unitario_actual: 0,
  stock_actual: stock,
  stock_minimo: minimo,
  stock_inicial_ref: inicial,
  estado_stock: stock < minimo ? 'ALERTA' : 'OK',
  compra_regla_tradicional: 0,
  costo_regla_tradicional_bs: 0,
  consumo_jornada_actual: 0,
  merma_acumulada: 0,
  variacion_precio_pct: 0,
  ...extra,
})

// Estado final de la demo (CLAUDE.md §8)
const CARNE = insumo('INS-01', 'g', 440, 1500, 2500, { compra_regla_tradicional: 2060, costo_regla_tradicional_bs: 115.36 })
const NARANJA = insumo('INS-11', 'g', 500, 2000, 3500, { compra_regla_tradicional: 3000, costo_regla_tradicional_bs: 21.6 })
const HUEVO = insumo('INS-04', 'unid', 44, 24, 60)

describe('regla tradicional (desde la vista SQL)', () => {
  it('toma Carne 2,060 g (115.36 Bs) y Naranja 3,000 g (21.60 Bs); el resto no compra', () => {
    const compras = comprasReglaDesdeVista([CARNE, NARANJA, HUEVO])
    expect(compras.map((c) => [c.insumo_id, c.cantidad, c.costo_estimado_bs])).toEqual([
      ['INS-01', 2060, 115.36],
      ['INS-11', 3000, 21.6],
    ])
  })
})

describe('límites antes de mostrar la sugerencia de IA', () => {
  it('acepta cantidades razonables', () => {
    expect(validarCompra({ insumo_id: 'INS-01', cantidad: 2500 }, CARNE)).toEqual({ ok: true })
  })

  it('rechaza cantidades absurdas (> 3× stock de referencia)', () => {
    const v = validarCompra({ insumo_id: 'INS-01', cantidad: 50000 }, CARNE)
    expect(v.ok).toBe(false)
  })

  it('rechaza negativos, insumos desconocidos y fracciones de unidades', () => {
    expect(validarCompra({ insumo_id: 'INS-01', cantidad: -1 }, CARNE).ok).toBe(false)
    expect(validarCompra({ insumo_id: 'INS-99', cantidad: 1 }, undefined).ok).toBe(false)
    expect(validarCompra({ insumo_id: 'INS-04', cantidad: 2.5 }, HUEVO).ok).toBe(false)
  })
})

describe('lectura tolerante del JSON de la IA', () => {
  it('descarta filas mal formadas', () => {
    const compras = leerCompras({
      compras: [{ insumo_id: 'INS-01', cantidad: '2500' }, { cantidad: 3 }, { insumo_id: 'INS-11', cantidad: 'mucho' }, null],
    })
    expect(compras).toEqual([expect.objectContaining({ insumo_id: 'INS-01', cantidad: 2500 })])
  })

  it('devuelve vacío si el JSON no tiene compras', () => {
    expect(leerCompras(null)).toEqual([])
    expect(leerCompras({ texto: 'hola' })).toEqual([])
  })
})

describe('confianza (historial corto ⇒ baja por defecto)', () => {
  it.each([
    ['alta', 'alta'],
    [80, 'alta'],
    [0.6, 'media'],
    [30, 'baja'],
    [undefined, 'baja'],
    ['???', 'baja'],
  ])('%s → %s', (entrada, esperado) => {
    expect(normalizarConfianza(entrada)).toBe(esperado)
  })
})

describe('decisión del admin (human-in-the-loop)', () => {
  const sugeridas = [
    { insumo_id: 'INS-01', cantidad: 2500 },
    { insumo_id: 'INS-11', cantidad: 2500 },
  ]

  it('sin cambios ⇒ APROBADA con las mismas cantidades', () => {
    expect(armarDecision(sugeridas, {})).toEqual({ estado: 'APROBADA', compras: sugeridas })
  })

  it('con cambios ⇒ AJUSTADA y las filas en 0 no generan orden de compra', () => {
    expect(armarDecision(sugeridas, { 'INS-01': 1500, 'INS-11': 0 })).toEqual({
      estado: 'AJUSTADA',
      compras: [{ insumo_id: 'INS-01', cantidad: 1500 }],
    })
  })
})
