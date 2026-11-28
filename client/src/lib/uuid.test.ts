import { describe, expect, it } from 'vitest'
import { generarUUID, UUID_REGEX } from './uuid'

describe('generarUUID', () => {
  it('usa crypto.randomUUID cuando existe', () => {
    expect(generarUUID({ randomUUID: () => 'nativo' })).toBe('nativo')
  })

  it('genera un v4 válido con getRandomValues (contexto no seguro http://192.168.x.x)', () => {
    const id = generarUUID({ getRandomValues: (a) => globalThis.crypto.getRandomValues(a) })
    expect(id).toMatch(UUID_REGEX)
  })

  it('cae a getRandomValues si randomUUID lanza error', () => {
    const id = generarUUID({
      randomUUID: () => {
        throw new Error('insecure context')
      },
      getRandomValues: (a) => globalThis.crypto.getRandomValues(a),
    })
    expect(id).toMatch(UUID_REGEX)
  })

  it('funciona incluso sin ninguna API de crypto', () => {
    expect(generarUUID({})).toMatch(UUID_REGEX)
  })

  it('no repite claves', () => {
    const claves = new Set(Array.from({ length: 500 }, () => generarUUID({})))
    expect(claves.size).toBe(500)
  })
})
