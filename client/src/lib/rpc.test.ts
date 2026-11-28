import { describe, expect, it } from 'vitest'
import { conReintentos, ErrorRpc, interpretarError } from './rpc'

describe('interpretarError', () => {
  it('reconoce STOCK_INSUFICIENTE y deja el detalle legible', () => {
    const e = interpretarError({ message: 'STOCK_INSUFICIENTE: Carne de res requiere 840 g y solo quedan 440 g' })
    expect(e.codigo).toBe('STOCK_INSUFICIENTE')
    expect(e.message).toBe('Carne de res requiere 840 g y solo quedan 440 g')
  })

  it('reconoce ACCESO_DENEGADO', () => {
    expect(interpretarError({ message: 'ACCESO_DENEGADO: El mesero no puede cobrar' }).codigo).toBe('ACCESO_DENEGADO')
  })

  it('reconoce falta de red', () => {
    expect(interpretarError({ message: 'TypeError: Failed to fetch' }).codigo).toBe('SIN_CONEXION')
  })

  it('reconoce una función inexistente (migración faltante)', () => {
    expect(interpretarError({ message: 'x', code: 'PGRST202' }).codigo).toBe('FUNCION_NO_EXISTE')
  })
})

describe('conReintentos (misma idempotency_key en cada intento)', () => {
  it('reintenta solo fallos de red', async () => {
    let llamadas = 0
    const r = await conReintentos(
      async () => {
        llamadas++
        if (llamadas < 3) throw new ErrorRpc('SIN_CONEXION', 'red')
        return 'ok'
      },
      3,
      1,
    )
    expect(r).toBe('ok')
    expect(llamadas).toBe(3)
  })

  it('no reintenta errores de negocio', async () => {
    let llamadas = 0
    await expect(
      conReintentos(
        async () => {
          llamadas++
          throw new ErrorRpc('STOCK_INSUFICIENTE', 'sin carne')
        },
        3,
        1,
      ),
    ).rejects.toThrow('sin carne')
    expect(llamadas).toBe(1)
  })
})
