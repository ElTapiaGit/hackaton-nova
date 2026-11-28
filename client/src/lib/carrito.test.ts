import { describe, expect, it } from 'vitest'
import { agregar, aItems, contarUnidades, envasesPrevios, totalPrevioCentavos, type Carrito } from './carrito'
import type { ProductoDisponible } from './tipos'

const p = (producto_id: string, precio: number, envase: boolean, categoria: 'Platos' | 'Bebidas'): ProductoDisponible => ({
  producto_id,
  nombre: producto_id,
  categoria,
  area_destino: categoria === 'Platos' ? 'Cocina' : 'Barra',
  precio_venta_bs: precio,
  requiere_envase_para_llevar: envase,
  porciones_disponibles: 99,
})

// Seed oficial (03_funciones_y_seed.sql)
const MENU = [
  p('PROD-01', 28, true, 'Platos'),
  p('PROD-02', 35, true, 'Platos'),
  p('PROD-03', 22, true, 'Platos'),
  p('PROD-04', 10, false, 'Bebidas'),
  p('PROD-05', 8, false, 'Bebidas'),
]

describe('carrito (vista previa; el total oficial lo da la RPC)', () => {
  it('#101 Mesa 3: 6 Silpancho + 4 Jugo = 208.00 Bs, sin envases', () => {
    const c: Carrito = { 'PROD-01': 6, 'PROD-04': 4 }
    expect(totalPrevioCentavos(c, MENU)).toBe(20800)
    expect(envasesPrevios(c, MENU, 'MESA')).toBe(0)
  })

  it('#102 Para llevar: 4 Silpancho + 4 Trancapecho + 2 Soda = 216.00 Bs y 8 envases', () => {
    const c: Carrito = { 'PROD-01': 4, 'PROD-03': 4, 'PROD-05': 2 }
    expect(totalPrevioCentavos(c, MENU)).toBe(21600)
    expect(envasesPrevios(c, MENU, 'PARA_LLEVAR')).toBe(8)
  })

  it('#103 Mesa 1: 2 Trancapecho + 2 Jugo + 2 Soda = 80.00 Bs', () => {
    expect(totalPrevioCentavos({ 'PROD-03': 2, 'PROD-04': 2, 'PROD-05': 2 }, MENU)).toBe(8000)
  })

  it('las bebidas nunca llevan envase', () => {
    expect(envasesPrevios({ 'PROD-04': 3, 'PROD-05': 5 }, MENU, 'PARA_LLEVAR')).toBe(0)
  })

  it('agrega, quita y respeta el máximo disponible', () => {
    let c: Carrito = {}
    c = agregar(c, 'PROD-01', 1, 2)
    c = agregar(c, 'PROD-01', 1, 2)
    c = agregar(c, 'PROD-01', 1, 2)
    expect(c['PROD-01']).toBe(2)
    c = agregar(c, 'PROD-01', -5)
    expect(c).toEqual({})
  })

  it('convierte a items para crear_pedido_atomico', () => {
    const c: Carrito = { 'PROD-01': 6, 'PROD-04': 4 }
    expect(aItems(c)).toEqual([
      { producto_id: 'PROD-01', cantidad: 6 },
      { producto_id: 'PROD-04', cantidad: 4 },
    ])
    expect(contarUnidades(c)).toBe(10)
  })
})
