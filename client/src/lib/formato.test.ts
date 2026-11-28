import { describe, expect, it } from 'vitest'
import {
  etiquetaModalidad,
  formatoBs,
  formatoCantidad,
  formatoDiffPts,
  formatoPct,
  formatoPrecioUnitario,
  minutosDesde,
} from './formato'

describe('formato (solo presentación de valores ya redondeados por SQL)', () => {
  it('muestra Bs con 2 decimales', () => {
    expect(formatoBs(504)).toBe('504.00 Bs')
    expect(formatoBs('10.43')).toBe('10.43 Bs')
    expect(formatoBs(115.36)).toBe('115.36 Bs')
  })

  it('muestra márgenes con 1 decimal', () => {
    expect(formatoPct(55.3)).toBe('55.3 %')
    expect(formatoPct(64)).toBe('64.0 %')
  })

  it('muestra la diferencia de margen con signo', () => {
    expect(formatoDiffPts(-4)).toBe('−4.0 pts')
    expect(formatoDiffPts(-4.6)).toBe('−4.6 pts')
    expect(formatoDiffPts(0)).toBe('0.0 pts')
  })

  it('muestra cantidades con separador de miles', () => {
    expect(formatoCantidad(1500, 'g')).toBe('1,500 g')
    expect(formatoCantidad(440, 'g')).toBe('440 g')
    expect(formatoCantidad(3500, 'ml')).toBe('3,500 ml')
  })

  it('convierte el costo base a Bs/kg y Bs/L para mostrar', () => {
    expect(formatoPrecioUnitario(0.056, 'g')).toBe('56.00 Bs/kg')
    expect(formatoPrecioUnitario(0.016, 'ml')).toBe('16.00 Bs/L')
    expect(formatoPrecioUnitario(0.9, 'unid')).toBe('0.90 Bs/unid')
  })

  it('etiqueta la modalidad', () => {
    expect(etiquetaModalidad('PARA_LLEVAR', null)).toBe('Para llevar')
    expect(etiquetaModalidad('MESA', '3')).toBe('Mesa 3')
    expect(etiquetaModalidad('MESA', 'Mesa 2')).toBe('Mesa 2')
  })

  it('cuenta minutos transcurridos', () => {
    const t = '2026-11-28T12:00:00Z'
    expect(minutosDesde(t, Date.parse('2026-11-28T12:07:30Z'))).toBe(7)
    expect(minutosDesde(null)).toBe(0)
  })
})
