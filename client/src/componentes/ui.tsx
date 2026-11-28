import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variante = 'primario' | 'secundario' | 'peligro' | 'exito' | 'fantasma'

const VARIANTES: Record<Variante, string> = {
  primario: 'bg-vino text-crema hover:bg-vino-oscuro',
  secundario: 'bg-white text-tinta border border-linea hover:bg-hueso',
  peligro: 'bg-alerta text-white hover:brightness-95',
  exito: 'bg-ok text-white hover:brightness-95',
  fantasma: 'text-gris hover:bg-hueso',
}

export function Boton({
  variante = 'primario',
  grande = false,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; grande?: boolean }) {
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition select-none
        disabled:cursor-not-allowed disabled:opacity-45 active:scale-[0.98]
        ${grande ? 'min-h-14 px-5 text-lg' : 'min-h-10 px-3.5 text-sm'} ${VARIANTES[variante]} ${className}`}
    />
  )
}

export function Tarjeta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-linea bg-white ${className}`}>{children}</div>
}

type Tono = 'ok' | 'alerta' | 'info' | 'neutro' | 'ambar' | 'vino'
const TONOS: Record<Tono, string> = {
  ok: 'bg-ok-suave text-ok',
  alerta: 'bg-alerta-suave text-alerta',
  info: 'bg-info-suave text-info',
  neutro: 'bg-hueso text-gris',
  ambar: 'bg-amber-100 text-amber-800',
  vino: 'bg-vino text-crema',
}

export function Insignia({ tono = 'neutro', children }: { tono?: Tono; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${TONOS[tono]}`}>
      {children}
    </span>
  )
}

export function Pestanas<T extends string>({
  opciones,
  valor,
  onCambio,
}: {
  opciones: { id: T; etiqueta: ReactNode }[]
  valor: T
  onCambio: (v: T) => void
}) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-hueso p-1">
      {opciones.map((o) => (
        <button
          key={o.id}
          onClick={() => onCambio(o.id)}
          className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition ${
            valor === o.id ? 'bg-white text-vino shadow-sm' : 'text-gris hover:text-tinta'
          }`}
        >
          {o.etiqueta}
        </button>
      ))}
    </div>
  )
}

export function Vacio({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-linea p-8 text-center text-sm text-gris">{children}</div>
}

export function Titulo({ children, accion }: { children: ReactNode; accion?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-lg font-bold text-vino">{children}</h2>
      {accion}
    </div>
  )
}
