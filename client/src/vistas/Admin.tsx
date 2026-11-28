import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { cliente } from '../lib/supabase'
import { useRealtime } from '../lib/realtime'
import { useUsuario } from '../lib/sesion'
import { actualizarPrecioInsumo, ErrorRpc, registrarMerma, resetDemoOficial } from '../lib/rpc'
import {
  formatoBs,
  formatoCantidad,
  formatoDiffBs,
  formatoDiffPts,
  formatoHora,
  formatoPct,
  formatoPrecioUnitario,
} from '../lib/formato'
import type { InsumoContexto, Merma, OrdenCompra, Pedido, ProductoRentabilidad, Proveedor, RecomendacionIA } from '../lib/tipos'
import { Encabezado } from '../componentes/Encabezado'
import { useAvisos } from '../componentes/Avisos'
import { TablaInventario } from '../componentes/TablaInventario'
import { PanelIA } from '../componentes/PanelIA'
import { QRConexion } from '../componentes/QRConexion'
import { partirNombre } from '../componentes/TarjetaComanda'
import { Boton, Insignia, Pestanas, Tarjeta, Titulo } from '../componentes/ui'

type Pestana = 'resumen' | 'inventario' | 'costos' | 'ia' | 'demo'

const err = (e: unknown) => (e instanceof ErrorRpc ? e.message : e instanceof Error ? e.message : String(e))

interface InsumoProveedor {
  id: string
  proveedor_id: string | null
}

export default function Admin() {
  const usuario = useUsuario()
  const avisar = useAvisos()
  const [pestana, setPestana] = useState<Pestana>('resumen')

  const [insumos, setInsumos] = useState<InsumoContexto[]>([])
  const [productos, setProductos] = useState<ProductoRentabilidad[]>([])
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [mermas, setMermas] = useState<Merma[]>([])
  const [proveedores, setProveedores] = useState<Proveedor[]>([])
  const [insumoProveedor, setInsumoProveedor] = useState<InsumoProveedor[]>([])
  const [recomendaciones, setRecomendaciones] = useState<RecomendacionIA[]>([])
  const [ordenes, setOrdenes] = useState<OrdenCompra[]>([])

  const cargar = useCallback(async () => {
    const sb = cliente()
    const [i, p, pe, m, pr, ip, r, o] = await Promise.all([
      sb.from('v_contexto_ia_insumos').select('*').order('insumo_id'),
      sb.from('v_productos_rentabilidad').select('*').order('id'),
      sb.from('pedidos').select('id, modalidad, numero_mesa, total_bs, envases_usados, estado_preparacion, estado_pago, es_historico, created_at').eq('es_historico', false).order('created_at'),
      sb.from('mermas').select('*').order('created_at', { ascending: false }).limit(12),
      sb.from('proveedores').select('id, nombre').order('id'),
      sb.from('insumos').select('id, proveedor_id'),
      sb.from('recomendaciones_ia').select('*').order('created_at', { ascending: false }).limit(10),
      sb.from('ordenes_compra').select('*').order('created_at', { ascending: false }).limit(20),
    ])
    if (!i.error) setInsumos(i.data as InsumoContexto[])
    if (!p.error) setProductos(p.data as ProductoRentabilidad[])
    if (!pe.error) setPedidos(pe.data as Pedido[])
    if (!m.error) setMermas(m.data as Merma[])
    if (!pr.error) setProveedores(pr.data as Proveedor[])
    if (!ip.error) setInsumoProveedor(ip.data as InsumoProveedor[])
    if (!r.error) setRecomendaciones(r.data as RecomendacionIA[])
    if (!o.error) setOrdenes(o.data as OrdenCompra[])
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  const conexion = useRealtime(
    'admin',
    [
      { table: 'pedidos' },
      { table: 'insumos' },
      { table: 'productos' },
      { table: 'mermas' },
      { table: 'recomendaciones_ia' },
      { table: 'proyecciones_demanda' },
    ],
    cargar,
  )

  const alertas = insumos.filter((i) => i.estado_stock === 'ALERTA')
  const pendientesIA = recomendaciones.filter((r) => r.estado === 'PENDIENTE_REVISION').length

  return (
    <div className="min-h-full pb-16">
      <Encabezado conexion={conexion} />
      <main className="mx-auto max-w-7xl space-y-4 px-4 py-4">
        <Pestanas
          valor={pestana}
          onCambio={setPestana}
          opciones={[
            { id: 'resumen', etiqueta: 'Resumen' },
            { id: 'inventario', etiqueta: <span>Inventario {alertas.length > 0 && <Insignia tono="alerta">{alertas.length}</Insignia>}</span> },
            { id: 'costos', etiqueta: 'Costos y precios' },
            { id: 'ia', etiqueta: <span>IA {pendientesIA > 0 && <Insignia tono="ambar">{pendientesIA}</Insignia>}</span> },
            { id: 'demo', etiqueta: 'Demo' },
          ]}
        />

        {pestana === 'resumen' && <Resumen pedidos={pedidos} alertas={alertas} productos={productos} irA={setPestana} />}
        {pestana === 'inventario' && (
          <>
            <TablaInventario insumos={insumos} />
            <FormMerma insumos={insumos} mermas={mermas} usuarioId={usuario.id} avisar={avisar} alCambiar={cargar} />
          </>
        )}
        {pestana === 'costos' && (
          <>
            <TablaRentabilidad productos={productos} />
            <FormPrecio insumos={insumos} proveedores={proveedores} insumoProveedor={insumoProveedor} usuarioId={usuario.id} avisar={avisar} alCambiar={cargar} />
          </>
        )}
        {pestana === 'ia' && (
          <PanelIA insumos={insumos} recomendaciones={recomendaciones} ordenes={ordenes} usuarioId={usuario.id} avisar={avisar} alCambiar={cargar} />
        )}
        {pestana === 'demo' && <Demo avisar={avisar} alCambiar={cargar} />}
      </main>
    </div>
  )
}

// ---------------------------------------------------------------------------

function Kpi({ titulo, valor, detalle, tono = 'normal' }: { titulo: string; valor: string; detalle?: string; tono?: 'normal' | 'alerta' }) {
  return (
    <Tarjeta className={`p-4 ${tono === 'alerta' ? 'border-alerta bg-alerta-suave/40' : ''}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-gris">{titulo}</div>
      <div className={`num mt-1 text-2xl font-extrabold ${tono === 'alerta' ? 'text-alerta' : 'text-vino'}`}>{valor}</div>
      {detalle && <div className="mt-0.5 text-xs text-gris">{detalle}</div>}
    </Tarjeta>
  )
}

function Resumen({
  pedidos,
  alertas,
  productos,
  irA,
}: {
  pedidos: Pedido[]
  alertas: InsumoContexto[]
  productos: ProductoRentabilidad[]
  irA: (p: Pestana) => void
}) {
  // Suma de totales ya calculados por la RPC (en centavos para evitar errores de punto flotante).
  const centavos = (lista: Pedido[]) => lista.reduce((s, p) => s + Math.round(Number(p.total_bs) * 100), 0)
  const ventas = centavos(pedidos) / 100
  const cobrado = centavos(pedidos.filter((p) => p.estado_pago === 'Pagado')) / 100
  const envases = pedidos.reduce((s, p) => s + p.envases_usados, 0)
  const afectados = productos.filter((p) => Number(p.diff_margen_pts) < 0)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Ventas de la jornada" valor={formatoBs(ventas)} detalle={`${pedidos.length} pedido(s)`} />
        <Kpi titulo="Cobrado" valor={formatoBs(cobrado)} detalle={`Por cobrar ${formatoBs(ventas - cobrado)}`} />
        <Kpi titulo="Envases usados" valor={String(envases)} detalle="Solo para llevar" />
        <Kpi titulo="Alertas de stock" valor={String(alertas.length)} detalle={alertas.map((a) => partirNombre(a.nombre)[0]).join(', ') || 'Todo OK'} tono={alertas.length ? 'alerta' : 'normal'} />
      </div>

      {afectados.length > 0 && (
        <Tarjeta className="border-amber-300 bg-amber-50 p-4">
          <div className="mb-2 font-semibold text-amber-900">📉 El alza de insumos redujo el margen de {afectados.length} producto(s)</div>
          <ul className="space-y-1 text-sm">
            {afectados.map((p) => (
              <li key={p.id} className="num flex flex-wrap justify-between gap-2">
                <span>{partirNombre(p.nombre)[0]}</span>
                <span>
                  {formatoPct(p.margen_anterior_pct)} → <b>{formatoPct(p.margen_actual_pct)}</b> <span className="text-alerta">({formatoDiffPts(p.diff_margen_pts)})</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <Boton variante="secundario" onClick={() => irA('costos')}>Ver costos</Boton>
            <Boton onClick={() => irA('ia')}>Pedir recomendación IA</Boton>
          </div>
        </Tarjeta>
      )}

      <Tarjeta className="overflow-x-auto p-4">
        <Titulo>Pedidos de la jornada</Titulo>
        <table className="w-full min-w-[520px] text-sm">
          <thead className="text-left text-xs uppercase text-gris">
            <tr>
              <th className="py-1">Pedido</th>
              <th className="py-1">Hora</th>
              <th className="py-1">Modalidad</th>
              <th className="py-1">Preparación</th>
              <th className="py-1">Pago</th>
              <th className="py-1 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {pedidos.map((p) => (
              <tr key={p.id} className="border-t border-linea">
                <td className="num py-1.5 font-semibold">{p.id}</td>
                <td className="num py-1.5">{formatoHora(p.created_at)}</td>
                <td className="py-1.5">{p.modalidad === 'PARA_LLEVAR' ? `Para llevar · ${p.envases_usados} env.` : p.numero_mesa}</td>
                <td className="py-1.5">{p.estado_preparacion}</td>
                <td className="py-1.5">
                  <Insignia tono={p.estado_pago === 'Pagado' ? 'ok' : 'ambar'}>{p.estado_pago}</Insignia>
                </td>
                <td className="num py-1.5 text-right font-semibold">{formatoBs(p.total_bs)}</td>
              </tr>
            ))}
            {pedidos.length === 0 && (
              <tr>
                <td colSpan={6} className="py-4 text-center text-gris">Sin pedidos en la jornada</td>
              </tr>
            )}
          </tbody>
        </table>
      </Tarjeta>
    </div>
  )
}

// ---------------------------------------------------------------------------

function TablaRentabilidad({ productos }: { productos: ProductoRentabilidad[] }) {
  return (
    <Tarjeta className="overflow-x-auto p-4">
      <Titulo>Costo y margen en tiempo real</Titulo>
      <table className="w-full min-w-[760px] text-sm">
        <thead className="text-left text-xs uppercase text-gris">
          <tr>
            <th className="py-1">Producto</th>
            <th className="py-1 text-right">Precio</th>
            <th className="py-1 text-right">Costo antes → ahora</th>
            <th className="py-1 text-right">Margen antes → ahora</th>
            <th className="py-1 text-right">Cambio</th>
            <th className="py-1 text-right">Costo para llevar</th>
          </tr>
        </thead>
        <tbody>
          {productos.map((p) => {
            const baja = Number(p.diff_margen_pts) < 0
            return (
              <tr key={p.id} className={`border-t border-linea ${baja ? 'bg-alerta-suave/40' : ''}`}>
                <td className="py-2">
                  <div className="font-semibold">{partirNombre(p.nombre)[0]}</div>
                  <div className="text-xs text-gris">{p.id} · {p.area_destino}</div>
                </td>
                <td className="num py-2 text-right">{formatoBs(p.precio_venta_bs)}</td>
                <td className="num py-2 text-right">
                  <span className="text-gris">{formatoBs(p.costo_anterior_bs)}</span> → <b>{formatoBs(p.costo_actual_bs)}</b>
                  {Number(p.diff_costo_bs) !== 0 && <div className="text-xs text-alerta">{formatoDiffBs(p.diff_costo_bs)}</div>}
                </td>
                <td className="num py-2 text-right">
                  <span className="text-gris">{formatoPct(p.margen_anterior_pct)}</span> → <b>{formatoPct(p.margen_actual_pct)}</b>
                </td>
                <td className={`num py-2 text-right font-semibold ${baja ? 'text-alerta' : 'text-gris'}`}>
                  {Number(p.diff_margen_pts) === 0 ? 'Sin cambio' : formatoDiffPts(p.diff_margen_pts)}
                </td>
                <td className="num py-2 text-right text-gris">{formatoBs(p.costo_para_llevar_bs)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-gris">El margen oficial no incluye el envase; «Costo para llevar» lo muestra aparte. Valores calculados y redondeados en PostgreSQL.</p>
    </Tarjeta>
  )
}

function FormPrecio({
  insumos,
  proveedores,
  insumoProveedor,
  usuarioId,
  avisar,
  alCambiar,
}: {
  insumos: InsumoContexto[]
  proveedores: Proveedor[]
  insumoProveedor: InsumoProveedor[]
  usuarioId: string
  avisar: ReturnType<typeof useAvisos>
  alCambiar: () => void
}) {
  const [insumoId, setInsumoId] = useState('INS-01')
  const [proveedorId, setProveedorId] = useState('')
  const [precio, setPrecio] = useState('')
  const [observacion, setObservacion] = useState('')
  const [enviando, setEnviando] = useState(false)

  const insumo = insumos.find((i) => i.insumo_id === insumoId)
  const provActual = useMemo(() => insumoProveedor.find((x) => x.id === insumoId)?.proveedor_id ?? '', [insumoProveedor, insumoId])
  useEffect(() => setProveedorId(provActual), [provActual])

  const unidadIngreso = insumo?.unidad === 'g' ? 'Bs/kg' : insumo?.unidad === 'ml' ? 'Bs/L' : 'Bs/unid'

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const valor = Number(precio)
    if (!insumo || !Number.isFinite(valor) || valor <= 0) return
    setEnviando(true)
    try {
      await actualizarPrecioInsumo({
        usuarioId,
        insumoId,
        proveedorId: proveedorId || null,
        precioIngresado: valor,
        esPrecioPorKgOL: true,
        observacion: observacion || `${valor.toFixed(2)} ${unidadIngreso} — ${insumo.nombre}`,
      })
      avisar('ok', `${insumo.nombre}: nuevo precio ${valor.toFixed(2)} ${unidadIngreso}`)
      setPrecio('')
      setObservacion('')
      alCambiar()
    } catch (e) {
      avisar('error', err(e))
    } finally {
      setEnviando(false)
    }
  }

  const campo = 'w-full rounded-lg border border-linea bg-white px-3 py-2'
  return (
    <Tarjeta className="p-4">
      <Titulo>Actualizar precio de insumo</Titulo>
      <form onSubmit={enviar} className="grid gap-3 md:grid-cols-[2fr_1.5fr_1fr_auto] md:items-end">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-gris">Insumo</span>
          <select value={insumoId} onChange={(e) => setInsumoId(e.target.value)} className={campo}>
            {insumos.map((i) => (
              <option key={i.insumo_id} value={i.insumo_id}>
                {i.insumo_id} · {i.nombre}
              </option>
            ))}
          </select>
          {insumo && <span className="mt-1 block text-xs text-gris">Actual: {formatoPrecioUnitario(insumo.costo_unitario_actual, insumo.unidad)}</span>}
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-gris">Proveedor</span>
          <select value={proveedorId} onChange={(e) => setProveedorId(e.target.value)} className={campo}>
            <option value="">(sin cambio)</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id} · {p.nombre}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-transparent">.</span>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-gris">Nuevo precio ({unidadIngreso})</span>
          <input type="number" inputMode="decimal" step="0.01" min="0" value={precio} onChange={(e) => setPrecio(e.target.value)} className={`num ${campo}`} placeholder="56.00" required />
          <span className="mt-1 block text-xs text-gris">Se guarda en Bs/{insumo?.unidad === 'unid' ? 'unid' : insumo?.unidad}</span>
        </label>
        <div className="md:pb-5">
          <Boton type="submit" disabled={enviando || !precio}>{enviando ? 'Guardando…' : 'Guardar precio'}</Boton>
        </div>
        <label className="text-sm md:col-span-4">
          <span className="mb-1 block text-xs font-semibold text-gris">Observación (opcional)</span>
          <input value={observacion} onChange={(e) => setObservacion(e.target.value)} className={campo} placeholder="Alza del proveedor" />
        </label>
      </form>
    </Tarjeta>
  )
}

function FormMerma({
  insumos,
  mermas,
  usuarioId,
  avisar,
  alCambiar,
}: {
  insumos: InsumoContexto[]
  mermas: Merma[]
  usuarioId: string
  avisar: ReturnType<typeof useAvisos>
  alCambiar: () => void
}) {
  const [insumoId, setInsumoId] = useState('INS-04')
  const [cantidad, setCantidad] = useState('')
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const insumo = insumos.find((i) => i.insumo_id === insumoId)
  const nombre = (id: string) => insumos.find((i) => i.insumo_id === id)?.nombre ?? id

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const valor = Number(cantidad)
    if (!Number.isFinite(valor) || valor <= 0 || !motivo.trim()) return
    setEnviando(true)
    try {
      const r = await registrarMerma({ usuarioId, insumoId, cantidad: valor, motivo: motivo.trim() })
      avisar(r.alerta_stock ? 'error' : 'ok', `${r.merma_id} registrada · stock ${formatoCantidad(r.stock_nuevo, insumo?.unidad)}${r.alerta_stock ? ' · ⚠ bajo el mínimo' : ''}`)
      setCantidad('')
      setMotivo('')
      alCambiar()
    } catch (e) {
      avisar('error', err(e))
    } finally {
      setEnviando(false)
    }
  }

  const campo = 'w-full rounded-lg border border-linea bg-white px-3 py-2'
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Tarjeta className="p-4">
        <Titulo>Registrar merma</Titulo>
        <form onSubmit={enviar} className="space-y-3">
          <select value={insumoId} onChange={(e) => setInsumoId(e.target.value)} className={campo}>
            {insumos.map((i) => (
              <option key={i.insumo_id} value={i.insumo_id}>
                {i.insumo_id} · {i.nombre}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <input type="number" inputMode="decimal" min="0" step="any" value={cantidad} onChange={(e) => setCantidad(e.target.value)} className={`num ${campo}`} placeholder="Cantidad" required />
            <span className="self-center text-sm text-gris">{insumo?.unidad}</span>
          </div>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} className={campo} placeholder="Motivo (p. ej. huevos rotos)" required />
          <Boton type="submit" variante="peligro" disabled={enviando}>{enviando ? 'Registrando…' : 'Registrar merma'}</Boton>
        </form>
      </Tarjeta>
      <Tarjeta className="p-4">
        <Titulo>Mermas recientes</Titulo>
        <ul className="divide-y divide-linea text-sm">
          {mermas.map((m) => (
            <li key={m.id} className="flex justify-between gap-3 py-1.5">
              <span className="min-w-0">
                <span className="font-medium">{partirNombre(nombre(m.insumo_id))[0]}</span>
                <span className="block truncate text-xs text-gris">
                  {m.id} · {m.motivo}
                  {m.es_historico ? ' · histórico' : ''}
                </span>
              </span>
              <span className="num shrink-0 text-right">
                {formatoCantidad(m.cantidad_perdida, m.unidad)}
                <span className="block text-xs text-alerta">{formatoBs(m.costo_perdido_bs)}</span>
              </span>
            </li>
          ))}
        </ul>
      </Tarjeta>
    </div>
  )
}

// ---------------------------------------------------------------------------

const GUION = [
  'Reset de la demo (próximo pedido PED-101)',
  'Admin sube INS-01 Carne (PROV-01) de 48.00 a 56.00 Bs/kg',
  '#101 Mesa 3: 6 Silpancho Clásico + 4 Jugo → 208.00 Bs',
  '#102 Para llevar: 4 Silpancho + 4 Trancapecho + 2 Soda → 216.00 Bs, 8 envases',
  '#103 Mesa 1: 2 Trancapecho + 2 Jugo + 2 Soda → 80.00 Bs',
  'Total jornada 504.00 Bs · Carne 440 g y Naranja 500 g en ALERTA',
  'IA: comparar con la regla (Carne 2,060 g / 115.36 Bs · Naranja 3,000 g / 21.60 Bs) y aprobar',
]

function Demo({ avisar, alCambiar }: { avisar: ReturnType<typeof useAvisos>; alCambiar: () => void }) {
  const [reseteando, setReseteando] = useState(false)

  async function reset() {
    if (!window.confirm('¿Restablecer TODOS los datos a los valores oficiales? Se borran pedidos, mermas y recomendaciones de hoy.')) return
    setReseteando(true)
    try {
      const r = await resetDemoOficial()
      avisar('ok', r.mensaje)
      alCambiar()
    } catch (e) {
      avisar('error', err(e))
    } finally {
      setReseteando(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Tarjeta className="p-4">
        <Titulo>Conectar dispositivos</Titulo>
        <QRConexion />
      </Tarjeta>
      <Tarjeta className="p-4">
        <Titulo>Guion de la demo</Titulo>
        <ol className="mb-4 list-inside list-decimal space-y-1 text-sm">
          {GUION.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ol>
        <Boton variante="peligro" onClick={reset} disabled={reseteando}>
          {reseteando ? 'Restableciendo…' : '↺ Reset de la demo'}
        </Boton>
      </Tarjeta>
    </div>
  )
}
