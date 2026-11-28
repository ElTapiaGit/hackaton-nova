import { useEffect, useMemo, useState } from 'react'
import {
  armarDecision,
  comprasReglaDesdeVista,
  leerCompras,
  leerImpactos,
  leerLista,
  leerTexto,
  leerTotal,
  normalizarConfianza,
  validarCompra,
} from '../lib/ia'
import { decidirRecomendacionIA, ErrorRpc, generarRecomendacion } from '../lib/rpc'
import { formatoBs, formatoCantidad, formatoHora, formatoPct } from '../lib/formato'
import type { CompraSugerida, InsumoContexto, OrdenCompra, RecomendacionIA } from '../lib/tipos'
import type { useAvisos } from './Avisos'
import { Boton, Insignia, Tarjeta, Titulo, Vacio } from './ui'

const ESTADO_TONO = { PENDIENTE_REVISION: 'ambar', APROBADA: 'ok', AJUSTADA: 'info', DESCARTADA: 'neutro' } as const
const ESTADO_TEXTO = { PENDIENTE_REVISION: 'Pendiente de revisión', APROBADA: 'Aprobada', AJUSTADA: 'Ajustada', DESCARTADA: 'Descartada' }

const err = (e: unknown) => (e instanceof ErrorRpc ? e.message : e instanceof Error ? e.message : String(e))

export function PanelIA({
  insumos,
  recomendaciones,
  ordenes,
  usuarioId,
  avisar,
  alCambiar,
}: {
  insumos: InsumoContexto[]
  recomendaciones: RecomendacionIA[]
  ordenes: OrdenCompra[]
  usuarioId: string
  avisar: ReturnType<typeof useAvisos>
  alCambiar: () => void
}) {
  const [seleccion, setSeleccion] = useState<string | null>(null)
  const [generando, setGenerando] = useState(false)
  const [decidiendo, setDecidiendo] = useState(false)
  const [editadas, setEditadas] = useState<Record<string, number>>({})

  const rec = recomendaciones.find((r) => r.id === seleccion) ?? recomendaciones[0] ?? null
  useEffect(() => setEditadas({}), [rec?.id])

  const porId = useMemo(() => new Map(insumos.map((i) => [i.insumo_id, i])), [insumos])

  async function generar() {
    setGenerando(true)
    try {
      const r = await generarRecomendacion(usuarioId)
      avisar('ok', r.origen === 'fallback_local' ? 'Recomendación generada con respaldo local' : 'Recomendación generada con Vertex AI')
      if (r.recomendacion_id) setSeleccion(r.recomendacion_id)
      alCambiar()
    } catch (e) {
      avisar('error', `No se pudo generar: ${err(e)}`)
    } finally {
      setGenerando(false)
    }
  }

  async function decidir(estado: 'APROBADA' | 'DESCARTADA', compras: CompraSugerida[]) {
    if (!rec) return
    setDecidiendo(true)
    try {
      if (estado === 'DESCARTADA') {
        await decidirRecomendacionIA({ usuarioId, recomendacionId: rec.id, estado, decision: { nota: 'Descartada por el administrador' } })
        avisar('info', 'Recomendación descartada')
      } else {
        const d = armarDecision(compras, editadas)
        await decidirRecomendacionIA({ usuarioId, recomendacionId: rec.id, estado: d.estado, decision: { compras: d.compras } })
        avisar('ok', `${d.estado === 'AJUSTADA' ? 'Ajustada' : 'Aprobada'}: ${d.compras.length} orden(es) de compra creadas`)
      }
      alCambiar()
    } catch (e) {
      avisar('error', err(e))
    } finally {
      setDecidiendo(false)
    }
  }

  // Regla tradicional: la del registro guardado o, si no hay, la que calcula la vista en SQL ahora.
  const comprasRegla = rec ? leerCompras(rec.regla_tradicional_json) : []
  const regla = comprasRegla.length ? comprasRegla : comprasReglaDesdeVista(insumos)
  const totalRegla = rec ? leerTotal(rec.regla_tradicional_json) : null
  const iaJson = rec?.recomendacion_ia_json
  const comprasIA = rec ? leerCompras(iaJson) : []
  const invalidas = comprasIA.filter((c) => !validarCompra({ ...c, cantidad: editadas[c.insumo_id] ?? c.cantidad }, porId.get(c.insumo_id)).ok)
  const pendiente = rec?.estado === 'PENDIENTE_REVISION'

  // Señales que la regla tradicional ignora (todas vienen calculadas desde la vista).
  const senales = insumos.filter((i) => i.estado_stock === 'ALERTA' || Number(i.variacion_precio_pct) !== 0 || Number(i.merma_acumulada) > 0)

  return (
    <div className="space-y-5">
      <Titulo
        accion={
          <Boton onClick={generar} disabled={generando}>
            {generando ? 'Analizando…' : '✨ Generar recomendación'}
          </Boton>
        }
      >
        Compras inteligentes e impacto de precios
      </Titulo>

      <Tarjeta className="p-4">
        <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-gris">Señales que la regla tradicional no mira</h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {senales.map((i) => (
            <div key={i.insumo_id} className="rounded-xl bg-hueso p-3 text-sm">
              <div className="mb-1 flex items-center justify-between gap-2 font-semibold">
                <span className="truncate">{i.nombre}</span>
                {i.estado_stock === 'ALERTA' && <Insignia tono="alerta">ALERTA</Insignia>}
              </div>
              <div className="num space-y-0.5 text-xs text-gris">
                <div>Stock {formatoCantidad(i.stock_actual, i.unidad)} / mín {formatoCantidad(i.stock_minimo, i.unidad)}</div>
                {Number(i.consumo_jornada_actual) > 0 && <div>Vendido hoy {formatoCantidad(i.consumo_jornada_actual, i.unidad)}</div>}
                {Number(i.variacion_precio_pct) !== 0 && (
                  <div className={Number(i.variacion_precio_pct) > 0 ? 'font-semibold text-alerta' : ''}>
                    Precio {Number(i.variacion_precio_pct) > 0 ? '+' : ''}
                    {Number(i.variacion_precio_pct).toFixed(2)} %
                  </div>
                )}
                {Number(i.merma_acumulada) > 0 && <div>Merma {formatoCantidad(i.merma_acumulada, i.unidad)}</div>}
              </div>
            </div>
          ))}
        </div>
      </Tarjeta>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Regla tradicional */}
        <Tarjeta className="p-4">
          <div className="mb-1 flex items-center justify-between">
            <h3 className="font-bold">📏 Regla tradicional</h3>
            <Insignia>Determinista</Insignia>
          </div>
          <p className="mb-3 text-xs text-gris">Si stock &lt; mínimo, comprar hasta el stock inicial.</p>
          {regla.length === 0 ? (
            <Vacio>Ningún insumo bajo el mínimo.</Vacio>
          ) : (
            <ul className="divide-y divide-linea text-sm">
              {regla.map((c) => {
                const i = porId.get(c.insumo_id)
                return (
                  <li key={c.insumo_id} className="flex justify-between gap-2 py-2">
                    <span>{c.nombre ?? i?.nombre ?? c.insumo_id}</span>
                    <span className="num text-right">
                      <b>{formatoCantidad(c.cantidad, c.unidad ?? i?.unidad)}</b>
                      {c.costo_estimado_bs !== undefined && <span className="block text-xs text-gris">{formatoBs(c.costo_estimado_bs)}</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          {totalRegla !== null && (
            <div className="mt-2 flex justify-between border-t border-linea pt-2 text-sm font-bold">
              <span>Total</span>
              <span className="num">{formatoBs(totalRegla)}</span>
            </div>
          )}
        </Tarjeta>

        {/* IA */}
        <Tarjeta className={`p-4 ${rec ? 'border-vino' : ''}`}>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">✨ Recomendación IA</h3>
            {rec && (
              <div className="flex flex-wrap gap-1">
                <Insignia tono={rec.origen === 'vertex_ai' ? 'vino' : 'ambar'}>{rec.origen === 'vertex_ai' ? 'Vertex AI' : 'Respaldo local'}</Insignia>
                <Insignia tono={normalizarConfianza((iaJson as Record<string, unknown>)?.confianza) === 'alta' ? 'ok' : 'ambar'}>
                  Confianza {normalizarConfianza((iaJson as Record<string, unknown>)?.confianza)}
                </Insignia>
                <Insignia tono={ESTADO_TONO[rec.estado]}>{ESTADO_TEXTO[rec.estado]}</Insignia>
              </div>
            )}
          </div>

          {!rec ? (
            <Vacio>Aún no hay recomendaciones. Pulsa «Generar recomendación».</Vacio>
          ) : (
            <>
              <p className="mb-3 text-xs text-gris">
                {formatoHora(rec.created_at)} · La IA sugiere; el administrador decide. Nada se compra ni se cambia sin aprobación.
              </p>
              <ul className="divide-y divide-linea text-sm">
                {comprasIA.map((c) => {
                  const i = porId.get(c.insumo_id)
                  const valor = editadas[c.insumo_id] ?? c.cantidad
                  const v = validarCompra({ insumo_id: c.insumo_id, cantidad: valor }, i)
                  return (
                    <li key={c.insumo_id} className="py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{c.nombre ?? i?.nombre ?? c.insumo_id}</span>
                        <span className="flex items-center gap-1">
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            disabled={!pendiente}
                            value={valor}
                            onChange={(e) => setEditadas((x) => ({ ...x, [c.insumo_id]: Number(e.target.value) }))}
                            className={`num w-24 rounded-lg border px-2 py-1 text-right font-bold ${v.ok ? 'border-linea' : 'border-alerta bg-alerta-suave'}`}
                          />
                          <span className="w-8 text-xs text-gris">{c.unidad ?? i?.unidad}</span>
                        </span>
                      </div>
                      {c.costo_estimado_bs !== undefined && valor === c.cantidad && (
                        <div className="num text-right text-xs text-gris">{formatoBs(c.costo_estimado_bs)}</div>
                      )}
                      {c.justificacion && <p className="mt-1 text-xs text-gris">{c.justificacion}</p>}
                      {!v.ok && <p className="mt-1 text-xs font-semibold text-alerta">⚠ {v.motivo}</p>}
                    </li>
                  )
                })}
                {comprasIA.length === 0 && <li className="py-3 text-sm text-gris">La IA no sugiere compras.</li>}
              </ul>
              {leerTotal(iaJson) !== null && Object.keys(editadas).length === 0 && (
                <div className="mt-2 flex justify-between border-t border-linea pt-2 text-sm font-bold">
                  <span>Total</span>
                  <span className="num">{formatoBs(leerTotal(iaJson))}</span>
                </div>
              )}
              {Object.keys(editadas).length > 0 && (
                <p className="mt-2 text-xs text-gris">Cantidades ajustadas: el costo de cada orden lo calcula el servidor al aprobar.</p>
              )}

              {leerTexto(iaJson, 'explicacion') && (
                <div className="mt-3 rounded-xl bg-vino/5 p-3 text-sm">
                  <div className="mb-1 font-semibold text-vino">¿Por qué es mejor que la regla?</div>
                  <p className="whitespace-pre-line">{leerTexto(iaJson, 'explicacion')}</p>
                </div>
              )}
              {leerLista(iaJson, 'advertencias').length > 0 && (
                <ul className="mt-2 list-inside list-disc text-xs text-amber-800">
                  {leerLista(iaJson, 'advertencias').map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}

              {pendiente && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Boton variante="exito" disabled={decidiendo || invalidas.length > 0} onClick={() => decidir('APROBADA', comprasIA)}>
                    {Object.keys(editadas).length ? 'Aprobar con ajustes' : 'Aprobar'}
                  </Boton>
                  <Boton variante="secundario" disabled={decidiendo} onClick={() => decidir('DESCARTADA', comprasIA)}>
                    Descartar
                  </Boton>
                  {invalidas.length > 0 && <span className="self-center text-xs text-alerta">Corrige las cantidades fuera de límite</span>}
                </div>
              )}
            </>
          )}
        </Tarjeta>
      </div>

      {rec && leerImpactos(iaJson).length > 0 && (
        <Tarjeta className="overflow-x-auto p-4">
          <h3 className="mb-2 font-bold">💲 Impacto en precios de venta</h3>
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs uppercase text-gris">
              <tr>
                <th className="py-1">Producto</th>
                <th className="py-1 text-right">Precio actual</th>
                <th className="py-1 text-right">Margen actual</th>
                <th className="py-1 text-right">Precio sugerido</th>
                <th className="py-1 text-right">Margen con sugerido</th>
              </tr>
            </thead>
            <tbody>
              {leerImpactos(iaJson).map((p) => (
                <tr key={p.producto_id} className="border-t border-linea">
                  <td className="py-2">
                    <div className="font-medium">{p.nombre}</div>
                    {p.comentario && <div className="text-xs text-gris">{p.comentario}</div>}
                  </td>
                  <td className="num py-2 text-right">{formatoBs(p.precio_actual_bs)}</td>
                  <td className="num py-2 text-right">{formatoPct(p.margen_actual_pct)}</td>
                  <td className="num py-2 text-right font-bold text-vino">{formatoBs(p.precio_sugerido_bs)}</td>
                  <td className="num py-2 text-right font-bold text-ok">{formatoPct(p.margen_con_sugerido_pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-gris">Sugerencia informativa: el cambio de precio de venta lo decide el administrador.</p>
        </Tarjeta>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta className="p-4">
          <h3 className="mb-2 font-bold">Historial de recomendaciones</h3>
          {recomendaciones.length === 0 ? (
            <p className="text-sm text-gris">Sin registros.</p>
          ) : (
            <ul className="space-y-1">
              {recomendaciones.map((r) => (
                <li key={r.id}>
                  <button
                    onClick={() => setSeleccion(r.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${r.id === rec?.id ? 'bg-hueso font-semibold' : 'hover:bg-hueso'}`}
                  >
                    <span>
                      {formatoHora(r.created_at)} · {r.origen === 'vertex_ai' ? 'Vertex AI' : 'Respaldo local'}
                    </span>
                    <Insignia tono={ESTADO_TONO[r.estado]}>{ESTADO_TEXTO[r.estado]}</Insignia>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
        <Tarjeta className="p-4">
          <h3 className="mb-1 font-bold">Órdenes de compra</h3>
          <p className="mb-2 text-xs text-gris">Se crean al aprobar. No suman stock hasta recibirse.</p>
          {ordenes.length === 0 ? (
            <p className="text-sm text-gris">Sin órdenes.</p>
          ) : (
            <ul className="divide-y divide-linea text-sm">
              {ordenes.map((o) => {
                const i = porId.get(o.insumo_id)
                return (
                  <li key={o.id} className="flex justify-between gap-2 py-1.5">
                    <span>{i?.nombre ?? o.insumo_id}</span>
                    <span className="num text-right">
                      {formatoCantidad(o.cantidad_solicitada, i?.unidad)} · {formatoBs(o.costo_estimado_bs)}
                      <span className="ml-2">
                        <Insignia tono="ambar">{o.estado}</Insignia>
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Tarjeta>
      </div>
    </div>
  )
}
