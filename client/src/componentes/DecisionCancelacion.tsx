import { useState } from 'react'
import type { Comanda } from '../lib/tipos'
import { Boton } from './ui'

/**
 * La caja decide qué hacer con una comanda ya preparada (o en preparación)
 * que el cliente canceló: llevársela o descartarla a mermas.
 * La regla real (envases, kardex, mermas) la aplica gestionar_cancelacion_comanda.
 */
export function DecisionCancelacion({
  comanda,
  envases,
  ocupado,
  onPasarParaLlevar,
  onDescartar,
  onVolver,
}: {
  comanda: Comanda
  /** Envases que usaría (solo platos; ya para llevar = 0). Vista previa, el servidor manda. */
  envases: number
  ocupado: boolean
  onPasarParaLlevar: (motivo: string) => void
  onDescartar: (motivo: string) => void
  /** Solo si se abrió desde «Cliente canceló» y aún no hay solicitud. */
  onVolver?: () => void
}) {
  const [motivo, setMotivo] = useState(comanda.motivo_cancelacion ?? 'Cliente canceló')
  const yaParaLlevar = comanda.modalidad === 'PARA_LLEVAR'
  const lista = comanda.estado === 'Listo' || comanda.listo_at !== null
  const motivoFinal = motivo.trim() || 'Cliente canceló'

  return (
    <div className="mt-2 w-full rounded-xl border-2 border-alerta bg-white p-3">
      <div className="mb-1 text-sm font-bold text-alerta">
        ⛔ Cliente canceló · {lista ? 'ya está preparado' : 'en preparación'}
      </div>
      <p className="mb-2 text-xs text-gris">¿Qué hacemos con lo que ya se preparó?</p>
      <input
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        className="mb-3 w-full rounded-lg border border-linea px-2.5 py-1.5 text-sm"
        placeholder="Motivo"
        aria-label="Motivo de la cancelación"
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <button
          disabled={ocupado}
          onClick={() => onPasarParaLlevar(motivoFinal)}
          className="rounded-xl border-2 border-terracota bg-terracota/10 p-3 text-left transition hover:bg-terracota/20 disabled:opacity-50"
        >
          <div className="font-bold text-terracota">🥡 Pasar para llevar</div>
          <div className="text-xs text-gris">
            El cliente se lo lleva y se cobra igual.{' '}
            {yaParaLlevar ? 'Ya era para llevar.' : envases > 0 ? `Usa ${envases} envase(s).` : 'Sin envases (bebidas).'}
          </div>
        </button>
        <button
          disabled={ocupado}
          onClick={() => {
            if (window.confirm(`¿Descartar ${comanda.area_destino} de ${comanda.pedido_id}? Los insumos se registran como merma y no se puede deshacer.`)) {
              onDescartar(motivoFinal)
            }
          }}
          className="rounded-xl border-2 border-alerta bg-alerta-suave/60 p-3 text-left transition hover:bg-alerta-suave disabled:opacity-50"
        >
          <div className="font-bold text-alerta">🗑️ Descartar a mermas</div>
          <div className="text-xs text-gris">Se pierde: los insumos se registran como merma.</div>
        </button>
      </div>
      {onVolver && (
        <div className="mt-2 text-right">
          <Boton variante="fantasma" onClick={onVolver} disabled={ocupado}>
            Volver
          </Boton>
        </div>
      )}
    </div>
  )
}
