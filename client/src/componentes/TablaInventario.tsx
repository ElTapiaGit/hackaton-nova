import { formatoCantidad, formatoPrecioUnitario } from '../lib/formato'
import type { InsumoContexto } from '../lib/tipos'
import { Insignia } from './ui'

/** Inventario en vivo desde v_contexto_ia_insumos (alerta = stock_actual < stock_minimo, calculada en SQL). */
export function TablaInventario({ insumos }: { insumos: InsumoContexto[] }) {
  const ordenados = [...insumos].sort((a, b) =>
    a.estado_stock === b.estado_stock ? a.insumo_id.localeCompare(b.insumo_id) : a.estado_stock === 'ALERTA' ? -1 : 1,
  )

  return (
    <div className="overflow-x-auto rounded-2xl border border-linea bg-white">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-hueso text-left text-xs uppercase tracking-wide text-gris">
          <tr>
            <th className="px-3 py-2">Insumo</th>
            <th className="px-3 py-2">Stock</th>
            <th className="px-3 py-2 text-right">Mínimo</th>
            <th className="px-3 py-2">Estado</th>
            <th className="px-3 py-2 text-right">Costo</th>
            <th className="px-3 py-2 text-right">Consumo jornada</th>
            <th className="px-3 py-2 text-right">Merma acum.</th>
          </tr>
        </thead>
        <tbody>
          {ordenados.map((i) => {
            const alerta = i.estado_stock === 'ALERTA'
            const ref = Math.max(Number(i.stock_inicial_ref), Number(i.stock_actual), 1)
            const pctBarra = Math.min(100, (Number(i.stock_actual) / ref) * 100)
            const pctMin = Math.min(100, (Number(i.stock_minimo) / ref) * 100)
            return (
              <tr key={i.insumo_id} className={`border-t border-linea ${alerta ? 'bg-alerta-suave/50' : ''}`}>
                <td className="px-3 py-2">
                  <div className="font-semibold">{i.nombre}</div>
                  <div className="text-xs text-gris">
                    {i.insumo_id}
                    {i.proveedor ? ` · ${i.proveedor}` : ''}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <div className={`num font-bold ${alerta ? 'text-alerta' : ''}`}>{formatoCantidad(i.stock_actual, i.unidad)}</div>
                  <div className="relative mt-1 h-1.5 w-28 rounded-full bg-hueso">
                    <div className={`h-full rounded-full ${alerta ? 'bg-alerta' : 'bg-ok'}`} style={{ width: `${pctBarra}%` }} />
                    <div className="absolute -top-0.5 h-2.5 w-0.5 bg-tinta/60" style={{ left: `${pctMin}%` }} title="Mínimo" />
                  </div>
                </td>
                <td className="num px-3 py-2 text-right text-gris">{formatoCantidad(i.stock_minimo, i.unidad)}</td>
                <td className="px-3 py-2">{alerta ? <Insignia tono="alerta">⚠ ALERTA</Insignia> : <Insignia tono="ok">OK</Insignia>}</td>
                <td className="num px-3 py-2 text-right">
                  {formatoPrecioUnitario(i.costo_unitario_actual, i.unidad)}
                  {Number(i.variacion_precio_pct) !== 0 && (
                    <div className={`text-xs font-semibold ${Number(i.variacion_precio_pct) > 0 ? 'text-alerta' : 'text-ok'}`}>
                      {Number(i.variacion_precio_pct) > 0 ? '▲ +' : '▼ '}
                      {Number(i.variacion_precio_pct).toFixed(2)} %
                    </div>
                  )}
                </td>
                <td className="num px-3 py-2 text-right">{formatoCantidad(i.consumo_jornada_actual, i.unidad)}</td>
                <td className="num px-3 py-2 text-right">{formatoCantidad(i.merma_acumulada, i.unidad)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
