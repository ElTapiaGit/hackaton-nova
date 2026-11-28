// Solo PRESENTACIÓN. Los valores ya vienen redondeados desde las vistas/RPC de
// PostgreSQL; aquí no se recalcula dinero, costos, márgenes ni stock.

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

const fmt2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmt1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const fmtEntero = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

/** 208 → "208.00 Bs" */
export function formatoBs(v: unknown): string {
  return `${fmt2.format(num(v))} Bs`
}

/** 55.3 → "55.3 %" */
export function formatoPct(v: unknown): string {
  return `${fmt1.format(num(v))} %`
}

/** −4.0 → "−4.0 pts", 0 → "0.0 pts" */
export function formatoDiffPts(v: unknown): string {
  const n = num(v)
  const signo = n > 0 ? '+' : n < 0 ? '−' : ''
  return `${signo}${fmt1.format(Math.abs(n))} pts`
}

/** 1.12 → "+1.12 Bs" */
export function formatoDiffBs(v: unknown): string {
  const n = num(v)
  const signo = n > 0 ? '+' : n < 0 ? '−' : ''
  return `${signo}${fmt2.format(Math.abs(n))} Bs`
}

/** (1500, 'g') → "1,500 g" · (3500, 'ml') → "3,500 ml" · (44, 'unid') → "44 unid" */
export function formatoCantidad(v: unknown, unidad?: string | null): string {
  const texto = fmtEntero.format(num(v))
  return unidad ? `${texto} ${unidad}` : texto
}

/** Precio guardado por g/ml → texto en Bs/kg o Bs/L (como lo ingresa el admin). */
export function formatoPrecioUnitario(costoBase: unknown, unidad: string): string {
  const n = num(costoBase)
  if (unidad === 'g') return `${fmt2.format(n * 1000)} Bs/kg`
  if (unidad === 'ml') return `${fmt2.format(n * 1000)} Bs/L`
  return `${fmt2.format(n)} Bs/unid`
}

export function formatoHora(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })
}

/** Minutos transcurridos desde `iso` hasta `ahora` (para el reloj de cada comanda). */
export function minutosDesde(iso: string | null | undefined, ahora: number = Date.now()): number {
  if (!iso) return 0
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 0
  return Math.max(0, Math.floor((ahora - t) / 60000))
}

export function etiquetaModalidad(modalidad: string, mesa?: string | null): string {
  if (modalidad === 'PARA_LLEVAR') return 'Para llevar'
  if (!mesa) return 'Mesa'
  return /^mesa/i.test(mesa) ? mesa : `Mesa ${mesa}`
}
