// Estado del carrito del mesero (puro, sin React, para poder testearlo).
// El total y los envases que se muestran ANTES de confirmar son una vista previa;
// el valor oficial es el que devuelve `crear_pedido_atomico`.
import type { Modalidad, ProductoDisponible } from './tipos'
import type { ItemPedido } from './rpc'

export type Carrito = Record<string, number> // producto_id → cantidad

export function agregar(c: Carrito, productoId: string, delta = 1, maximo = Infinity): Carrito {
  const actual = c[productoId] ?? 0
  const nuevo = Math.max(0, Math.min(actual + delta, maximo))
  const copia = { ...c }
  if (nuevo === 0) delete copia[productoId]
  else copia[productoId] = nuevo
  return copia
}

export function aItems(c: Carrito): ItemPedido[] {
  return Object.entries(c)
    .filter(([, cantidad]) => cantidad > 0)
    .map(([producto_id, cantidad]) => ({ producto_id, cantidad }))
}

export function contarUnidades(c: Carrito): number {
  return Object.values(c).reduce((s, n) => s + n, 0)
}

/** Vista previa en centavos (enteros) para no arrastrar errores de punto flotante. */
export function totalPrevioCentavos(c: Carrito, productos: ProductoDisponible[]): number {
  const porId = new Map(productos.map((p) => [p.producto_id, p]))
  return Object.entries(c).reduce((s, [id, cant]) => {
    const p = porId.get(id)
    return p ? s + Math.round(Number(p.precio_venta_bs) * 100) * cant : s
  }, 0)
}

/** Envases: solo PARA_LLEVAR, 1 por plato que lo requiera; nunca por bebida. */
export function envasesPrevios(c: Carrito, productos: ProductoDisponible[], modalidad: Modalidad): number {
  if (modalidad !== 'PARA_LLEVAR') return 0
  const porId = new Map(productos.map((p) => [p.producto_id, p]))
  return Object.entries(c).reduce((s, [id, cant]) => (porId.get(id)?.requiere_envase_para_llevar ? s + cant : s), 0)
}
