import { useEffect, useState } from 'react'
import { calcularCambio, sugerenciasPago } from '../lib/cambio'
import { formatoBs } from '../lib/formato'
import { Boton } from './ui'

/** Ventana de cobro en efectivo: la cajera ingresa lo que entregó el cliente y ve el cambio. */
export function PanelCambio({
  pedidoId,
  detalle,
  totalBs,
  ocupado,
  onConfirmar,
  onCerrar,
}: {
  pedidoId: string
  detalle: string
  totalBs: number
  ocupado: boolean
  onConfirmar: () => void
  onCerrar: () => void
}) {
  const [texto, setTexto] = useState('')
  const recibido = texto.trim() === '' ? null : Number(texto.replace(',', '.'))
  const r = calcularCambio(totalBs, recibido)

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && !ocupado && onCerrar()
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [ocupado, onCerrar])

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-tinta/50 p-4 sm:items-center"
      onClick={() => !ocupado && onCerrar()}
      role="dialog"
      aria-modal="true"
      aria-label={`Cobro en efectivo de ${pedidoId}`}
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-gris">💵 Cobro en efectivo</div>
            <div className="text-lg font-bold">
              {pedidoId} <span className="text-sm font-normal text-gris">· {detalle}</span>
            </div>
          </div>
          <button onClick={onCerrar} disabled={ocupado} className="rounded-lg px-2 py-1 text-xl text-gris hover:bg-hueso" aria-label="Cerrar">
            ×
          </button>
        </div>

        <div className="mb-3 flex items-baseline justify-between rounded-xl bg-hueso px-4 py-3">
          <span className="text-sm font-semibold text-gris">Total a cobrar</span>
          <span className="num text-2xl font-extrabold text-vino">{formatoBs(totalBs)}</span>
        </div>

        <label className="mb-2 block text-sm font-semibold" htmlFor="recibido">
          ¿Cuánto entregó el cliente?
        </label>
        <div className="mb-2 flex items-center gap-2">
          <input
            id="recibido"
            autoFocus
            type="text"
            inputMode="decimal"
            value={texto}
            onChange={(e) => setTexto(e.target.value.replace(/[^\d.,]/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && r.estado === 'ok' && !ocupado && onConfirmar()}
            className="num w-full rounded-xl border-2 border-linea px-3 py-2.5 text-right text-2xl font-bold focus:border-vino focus:outline-none"
            placeholder="0.00"
          />
          <span className="text-lg font-semibold text-gris">Bs</span>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          <button onClick={() => setTexto(totalBs.toFixed(2))} className="min-h-10 rounded-lg bg-hueso px-3 text-sm font-semibold hover:bg-linea">
            Exacto
          </button>
          {sugerenciasPago(totalBs).map((b) => (
            <button key={b} onClick={() => setTexto(String(b))} className="num min-h-10 rounded-lg bg-hueso px-3 text-sm font-semibold hover:bg-linea">
              {b} Bs
            </button>
          ))}
        </div>

        <div
          className={`mb-4 rounded-xl px-4 py-3 ${
            r.estado === 'ok' ? 'bg-ok-suave' : r.estado === 'falta' ? 'bg-alerta-suave' : 'bg-hueso'
          }`}
          aria-live="polite"
        >
          {r.estado === 'sin_monto' && <p className="text-center text-sm text-gris">Ingresa el monto para ver el cambio</p>}
          {r.estado === 'falta' && (
            <div className="flex items-baseline justify-between">
              <span className="font-semibold text-alerta">Falta</span>
              <span className="num text-2xl font-extrabold text-alerta">{formatoBs(r.faltaBs)}</span>
            </div>
          )}
          {r.estado === 'ok' && (
            <>
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-ok">Cambio a devolver</span>
                <span className="num text-3xl font-extrabold text-ok">{formatoBs(r.cambioBs)}</span>
              </div>
              {r.desglose.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {r.desglose.map((d) => (
                    <span key={d.valorBs} className="num rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-ok">
                      {d.cantidad} × {d.valorBs >= 1 ? `${d.valorBs} Bs` : `${Math.round(d.valorBs * 100)} ctvs`}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <Boton grande variante="exito" className="w-full" disabled={r.estado !== 'ok' || ocupado} onClick={onConfirmar}>
          {ocupado ? 'Registrando…' : `Cobrar ${formatoBs(totalBs)} en efectivo`}
        </Boton>
      </div>
    </div>
  )
}
