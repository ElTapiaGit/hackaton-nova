import { describe, expect, it } from 'vitest'
import { calcularCambio, sugerenciasPago } from './cambio'

describe('calcularCambio (ayuda de caja en efectivo)', () => {
  it('ejemplo: total 127 Bs, el cliente da 200 Bs → cambio 73 Bs', () => {
    const r = calcularCambio(127, 200)
    expect(r).toEqual({
      estado: 'ok',
      cambioBs: 73,
      desglose: [
        { valorBs: 50, cantidad: 1 },
        { valorBs: 20, cantidad: 1 },
        { valorBs: 2, cantidad: 1 },
        { valorBs: 1, cantidad: 1 },
      ],
    })
  })

  it('pedido #101 de la demo: 208 Bs pagados con 210 → cambio 2 Bs', () => {
    expect(calcularCambio(208, 210)).toMatchObject({ estado: 'ok', cambioBs: 2 })
  })

  it('monto exacto → cambio 0 sin desglose', () => {
    expect(calcularCambio(80, 80)).toEqual({ estado: 'ok', cambioBs: 0, desglose: [] })
  })

  it('si el cliente da menos, indica cuánto falta', () => {
    expect(calcularCambio(216, 200)).toEqual({ estado: 'falta', faltaBs: 16 })
  })

  it('maneja centavos sin errores de punto flotante', () => {
    expect(calcularCambio(10.43, 20)).toMatchObject({ estado: 'ok', cambioBs: 9.57 })
    const r = calcularCambio(0.3, 0.5)
    expect(r).toEqual({ estado: 'ok', cambioBs: 0.2, desglose: [{ valorBs: 0.2, cantidad: 1 }] })
  })

  it('sin monto, vacío o negativo no calcula', () => {
    expect(calcularCambio(127, null)).toEqual({ estado: 'sin_monto' })
    expect(calcularCambio(127, 0)).toEqual({ estado: 'sin_monto' })
    expect(calcularCambio(127, NaN)).toEqual({ estado: 'sin_monto' })
  })
})

describe('sugerenciasPago', () => {
  it('propone billetes razonables por encima del total', () => {
    expect(sugerenciasPago(127)).toEqual([130, 140, 150, 200])
    expect(sugerenciasPago(80)).toEqual([100, 200])
  })
})
