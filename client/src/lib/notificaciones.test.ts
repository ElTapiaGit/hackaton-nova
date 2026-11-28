import { describe, expect, it } from 'vitest'
import { comandaRecienLista } from './notificaciones'

const fila = (estado: string) => ({
  id: 'c1',
  pedido_id: 'PED-101',
  area_destino: 'Cocina',
  modalidad: 'MESA',
  numero_mesa: 'Mesa 3',
  estado,
})

describe('comandaRecienLista (aviso al mesero)', () => {
  it('avisa cuando la comanda pasa a Listo', () => {
    expect(comandaRecienLista({ eventType: 'UPDATE', new: fila('Listo'), old: { id: 'c1' } })).toEqual({
      id: 'c1',
      pedido_id: 'PED-101',
      area_destino: 'Cocina',
      modalidad: 'MESA',
      numero_mesa: 'Mesa 3',
    })
  })

  it('no avisa en otros estados', () => {
    for (const estado of ['Pendiente', 'En preparación', 'Entregado', 'Cancelado']) {
      expect(comandaRecienLista({ eventType: 'UPDATE', new: fila(estado), old: { id: 'c1' } })).toBeNull()
    }
  })

  it('no avisa en inserciones ni borrados', () => {
    expect(comandaRecienLista({ eventType: 'INSERT', new: fila('Listo'), old: null })).toBeNull()
    expect(comandaRecienLista({ eventType: 'DELETE', new: null, old: fila('Listo') })).toBeNull()
  })

  it('no repite el aviso si ya estaba en Listo', () => {
    expect(comandaRecienLista({ eventType: 'UPDATE', new: fila('Listo'), old: fila('Listo') })).toBeNull()
  })
})
