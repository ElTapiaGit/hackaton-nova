// Ayuda de caja para cobros en efectivo: cuánto devolver al cliente.
// Es solo una ayuda en pantalla: no se guarda nada. El monto cobrado oficial
// sigue siendo pedidos.total_bs (lo registra cobrar_pedido).
// Todo en centavos (enteros) para no arrastrar errores de punto flotante.

/** Billetes y monedas en circulación en Bolivia, en centavos, de mayor a menor. */
export const DENOMINACIONES = [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10]

/** Billetes que suele entregar el cliente, para los botones rápidos. */
export const BILLETES = [10, 20, 50, 100, 200]

export const aCentavos = (bs: number) => Math.round(bs * 100)

export type ResultadoCambio =
  | { estado: 'sin_monto' }
  | { estado: 'falta'; faltaBs: number }
  | { estado: 'ok'; cambioBs: number; desglose: { valorBs: number; cantidad: number }[] }

export function calcularCambio(totalBs: number, recibidoBs: number | null): ResultadoCambio {
  if (recibidoBs === null || !Number.isFinite(recibidoBs) || recibidoBs <= 0) return { estado: 'sin_monto' }
  const total = aCentavos(totalBs)
  const recibido = aCentavos(recibidoBs)
  if (recibido < total) return { estado: 'falta', faltaBs: (total - recibido) / 100 }

  let resto = recibido - total
  const desglose: { valorBs: number; cantidad: number }[] = []
  for (const d of DENOMINACIONES) {
    const cantidad = Math.floor(resto / d)
    if (cantidad > 0) {
      desglose.push({ valorBs: d / 100, cantidad })
      resto -= cantidad * d
    }
  }
  return { estado: 'ok', cambioBs: (recibido - total) / 100, desglose }
}

/** Sugerencias de billetes con los que el cliente podría pagar (sin repetir el monto exacto). */
export function sugerenciasPago(totalBs: number): number[] {
  const total = aCentavos(totalBs)
  const sugeridas = new Set<number>()
  for (const b of BILLETES) {
    const c = b * 100
    const redondeado = Math.ceil(total / c) * c // siguiente múltiplo de ese billete
    if (redondeado > total) sugeridas.add(redondeado / 100)
  }
  return [...sugeridas].sort((a, b) => a - b).slice(0, 4)
}
