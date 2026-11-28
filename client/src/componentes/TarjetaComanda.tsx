import { etiquetaModalidad, minutosDesde } from '../lib/formato'
import type { Comanda, EstadoComanda } from '../lib/tipos'
import { Boton, Insignia } from './ui'

/** "Silpancho Especial (Doble Huevo y Extra Carne)" → ["Silpancho Especial", "Doble Huevo y Extra Carne"] */
export function partirNombre(nombre: string): [string, string | null] {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(nombre)
  return m ? [m[1], m[2]] : [nombre, null]
}

const ETIQUETA: Record<EstadoComanda, string> = {
  Pendiente: 'Pendiente',
  'En preparación': 'En preparación',
  Listo: 'Listo',
  Entregado: 'Entregado',
  Cancelacion_Solicitada: 'Cancelación solicitada',
  Cancelado: 'Cancelado',
}

export function InsigniaEstado({ estado }: { estado: EstadoComanda }) {
  const tono =
    estado === 'Listo' ? 'ok' : estado === 'En preparación' ? 'info' : estado === 'Pendiente' ? 'ambar' : estado === 'Entregado' ? 'neutro' : 'alerta'
  return <Insignia tono={tono}>{ETIQUETA[estado]}</Insignia>
}

export function TarjetaComanda({
  comanda,
  ahora,
  ocupado,
  nueva,
  onAvanzar,
}: {
  comanda: Comanda
  ahora: number
  ocupado: boolean
  nueva: boolean
  onAvanzar: () => void
}) {
  const minutos = minutosDesde(comanda.created_at, ahora)
  const paraLlevar = comanda.modalidad === 'PARA_LLEVAR'
  const accion =
    comanda.estado === 'Pendiente' ? 'Empezar' : comanda.estado === 'En preparación' ? 'Marcar listo' : null

  return (
    <article
      className={`rounded-2xl border-2 bg-white p-4 shadow-sm ${nueva ? 'animar-entrada' : ''} ${
        comanda.estado === 'Cancelacion_Solicitada' ? 'border-alerta' : paraLlevar ? 'border-terracota' : 'border-linea'
      }`}
    >
      <header className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="num text-xl font-extrabold">{comanda.pedido_id}</div>
          <div className={`text-sm font-semibold ${paraLlevar ? 'text-terracota' : 'text-gris'}`}>
            {paraLlevar ? '🥡 ' : '🍽️ '}
            {etiquetaModalidad(comanda.modalidad, comanda.numero_mesa)}
          </div>
        </div>
        <div className={`num rounded-lg px-2 py-1 text-sm font-bold ${minutos >= 15 ? 'bg-alerta text-white' : minutos >= 8 ? 'bg-amber-100 text-amber-800' : 'bg-hueso text-gris'}`}>
          {minutos} min
        </div>
      </header>

      <ul className="mb-3 space-y-1.5">
        {comanda.items_json.map((i) => {
          const [principal, detalle] = partirNombre(i.nombre)
          return (
            <li key={i.producto_id} className="flex items-baseline gap-3">
              <span className="num min-w-9 rounded-md bg-vino px-1.5 text-center text-lg font-extrabold text-crema">{i.cantidad}</span>
              <span className="leading-tight">
                <span className="text-lg font-semibold">{principal}</span>
                {detalle && <span className="block text-xs text-gris">{detalle}</span>}
              </span>
            </li>
          )
        })}
      </ul>

      {comanda.envases_requeridos > 0 && (
        <div className="mb-3 rounded-lg bg-terracota/10 px-3 py-2 text-sm font-bold text-terracota">
          📦 {comanda.envases_requeridos} envases para llevar
        </div>
      )}

      {comanda.estado === 'Cancelacion_Solicitada' ? (
        <div className="rounded-lg bg-alerta-suave px-3 py-2 text-sm font-semibold text-alerta">
          ⛔ Cancelación solicitada · esperando caja
          {comanda.motivo_cancelacion && <div className="font-normal">{comanda.motivo_cancelacion}</div>}
        </div>
      ) : accion ? (
        <Boton grande variante={comanda.estado === 'Pendiente' ? 'primario' : 'exito'} className="w-full" disabled={ocupado} onClick={onAvanzar}>
          {ocupado ? '…' : accion}
        </Boton>
      ) : (
        <div className="rounded-lg bg-ok-suave px-3 py-2 text-center text-sm font-semibold text-ok">✅ Listo · esperando al mesero</div>
      )}
    </article>
  )
}
