import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cliente } from '../lib/supabase'
import { sonarAviso, useRealtime } from '../lib/realtime'
import { comandaRecienLista, vibrar } from '../lib/notificaciones'
import { BotonSonido, useSonido } from '../componentes/BotonSonido'
import { useUsuario } from '../lib/sesion'
import { generarUUID } from '../lib/uuid'
import { agregar, aItems, contarUnidades, envasesPrevios, totalPrevioCentavos, type Carrito } from '../lib/carrito'
import {
  avanzarEstadoComanda,
  cobrarPedido,
  crearPedidoAtomico,
  ErrorRpc,
  gestionarCancelacionComanda,
  type AccionCancelacion,
} from '../lib/rpc'
import { etiquetaModalidad, formatoBs, formatoHora } from '../lib/formato'
import type { Comanda, MetodoPago, Modalidad, Pedido, ProductoDisponible } from '../lib/tipos'
import { Encabezado } from '../componentes/Encabezado'
import { useAvisos } from '../componentes/Avisos'
import { Boton, Insignia, Pestanas, Tarjeta, Titulo, Vacio } from '../componentes/ui'
import { InsigniaEstado, partirNombre } from '../componentes/TarjetaComanda'
import { DecisionCancelacion } from '../componentes/DecisionCancelacion'
import { PanelCambio } from '../componentes/PanelCambio'

const MESAS = ['1', '2', '3', '4', '5', '6', '7', '8']

const mensajeError = (e: unknown) => (e instanceof ErrorRpc ? e.message : e instanceof Error ? e.message : String(e))

export default function Mesero() {
  const usuario = useUsuario()
  const avisar = useAvisos()
  const esCaja = usuario.rol === 'cajera' || usuario.rol === 'admin'

  const [menu, setMenu] = useState<ProductoDisponible[]>([])
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [comandas, setComandas] = useState<Comanda[]>([])
  const [pestana, setPestana] = useState<'nuevo' | 'pedidos'>('nuevo')

  const cargar = useCallback(async () => {
    const sb = cliente()
    const [m, p] = await Promise.all([
      sb.from('v_disponibilidad_menu').select('*').order('producto_id'),
      sb
        .from('pedidos')
        .select('id, modalidad, numero_mesa, total_bs, envases_usados, estado_preparacion, estado_pago, es_historico, created_at')
        .eq('es_historico', false)
        .order('created_at', { ascending: false })
        .limit(40),
    ])
    if (!m.error) setMenu(m.data as ProductoDisponible[])
    if (!p.error) {
      const lista = p.data as Pedido[]
      setPedidos(lista)
      if (lista.length) {
        const c = await sb.from('comandas').select('*').in('pedido_id', lista.map((x) => x.id))
        if (!c.error) setComandas(c.data as Comanda[])
      } else setComandas([])
    }
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  // Aviso al mesero cuando Cocina o Barra marcan una comanda como «Listo».
  const sonido = useSonido()
  const avisadas = useRef(new Set<string>())

  const conexion = useRealtime(
    'mesero',
    [{ table: 'pedidos' }, { table: 'comandas' }, { table: 'insumos' }, { table: 'productos' }],
    cargar,
    (payload) => {
      const c = comandaRecienLista(payload)
      if (!c || avisadas.current.has(c.id)) return
      avisadas.current.add(c.id)
      const area = c.area_destino === 'Cocina' ? '🍳 Cocina' : '🥤 Barra'
      avisar('listo', `🔔 ${c.pedido_id} listo para entregar · ${area} · ${etiquetaModalidad(c.modalidad, c.numero_mesa)}`)
      if (sonido.sonidoRef.current) sonarAviso()
      vibrar()
    },
  )

  const comandasPorPedido = useMemo(() => {
    const m = new Map<string, Comanda[]>()
    for (const c of comandas) m.set(c.pedido_id, [...(m.get(c.pedido_id) ?? []), c])
    return m
  }, [comandas])

  const platosConEnvase = useMemo(
    () => new Set(menu.filter((p) => p.requiere_envase_para_llevar).map((p) => p.producto_id)),
    [menu],
  )

  const activos = pedidos.filter((p) => !(p.estado_preparacion === 'Entregado' && p.estado_pago === 'Pagado') && p.estado_preparacion !== 'Cancelado')
  const listos = comandas.filter((c) => c.estado === 'Listo').length

  return (
    <div className="min-h-full pb-24">
      <Encabezado conexion={conexion}>
        <BotonSonido activo={sonido.activo} alternar={sonido.alternar} />
      </Encabezado>
      <main className="mx-auto max-w-7xl px-4 py-4">
        <div className="mb-4">
          <Pestanas
            valor={pestana}
            onCambio={setPestana}
            opciones={[
              { id: 'nuevo', etiqueta: 'Nuevo pedido' },
              {
                id: 'pedidos',
                etiqueta: (
                  <span className="inline-flex items-center gap-2">
                    Pedidos activos <Insignia tono={listos ? 'ok' : 'neutro'}>{listos ? `${listos} listo(s)` : activos.length}</Insignia>
                  </span>
                ),
              },
            ]}
          />
        </div>

        {pestana === 'nuevo' ? (
          <NuevoPedido menu={menu} usuarioId={usuario.id} alCrear={() => void cargar()} avisar={avisar} />
        ) : (
          <ListaPedidos
            pedidos={pedidos}
            comandasPorPedido={comandasPorPedido}
            platosConEnvase={platosConEnvase}
            esCaja={esCaja}
            usuarioId={usuario.id}
            avisar={avisar}
            alCambiar={() => void cargar()}
          />
        )}
      </main>
    </div>
  )
}

// ---------------------------------------------------------------------------

function NuevoPedido({
  menu,
  usuarioId,
  alCrear,
  avisar,
}: {
  menu: ProductoDisponible[]
  usuarioId: string
  alCrear: () => void
  avisar: ReturnType<typeof useAvisos>
}) {
  const [modalidad, setModalidad] = useState<Modalidad>('MESA')
  const [mesa, setMesa] = useState('3')
  const [carrito, setCarrito] = useState<Carrito>({})
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Una clave por borrador de pedido; se reutiliza en los reintentos de red.
  const [clave, setClave] = useState(generarUUID)

  useEffect(() => {
    if (!enviando) setClave(generarUUID())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carrito, modalidad, mesa])

  const porId = new Map(menu.map((p) => [p.producto_id, p]))
  const unidades = contarUnidades(carrito)
  const totalPrevio = totalPrevioCentavos(carrito, menu) / 100
  const envases = envasesPrevios(carrito, menu, modalidad)

  async function confirmar() {
    setEnviando(true)
    setError(null)
    try {
      const r = await crearPedidoAtomico({
        usuarioId,
        modalidad,
        numeroMesa: modalidad === 'MESA' ? `Mesa ${mesa}` : null,
        items: aItems(carrito),
        idempotencyKey: clave,
      })
      if (r.duplicado_evitado) {
        avisar('info', `${r.pedido_id} ya estaba registrado (duplicado evitado)`)
      } else {
        const env = r.envases_usados ? ` · ${r.envases_usados} envases` : ''
        avisar('ok', `${r.pedido_id} registrado · ${formatoBs(r.total_bs)}${env}`)
      }
      setCarrito({})
      alCrear()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setEnviando(false)
    }
  }

  const grupos: { titulo: string; items: ProductoDisponible[] }[] = [
    { titulo: 'Platos · Cocina', items: menu.filter((p) => p.categoria === 'Platos') },
    { titulo: 'Bebidas · Barra', items: menu.filter((p) => p.categoria === 'Bebidas') },
  ]

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-5">
        {grupos.map((g) => (
          <section key={g.titulo}>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gris">{g.titulo}</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {g.items.map((p) => {
                const enCarrito = carrito[p.producto_id] ?? 0
                const agotado = p.porciones_disponibles <= 0
                const [principal, detalle] = partirNombre(p.nombre)
                return (
                  <button
                    key={p.producto_id}
                    disabled={agotado || enCarrito >= p.porciones_disponibles}
                    onClick={() => setCarrito((c) => agregar(c, p.producto_id, 1, p.porciones_disponibles))}
                    className={`relative flex min-h-32 flex-col justify-between rounded-2xl border p-3 text-left transition active:scale-[0.98]
                      disabled:cursor-not-allowed disabled:opacity-50 ${enCarrito ? 'border-vino bg-vino/5' : 'border-linea bg-white hover:border-terracota'}`}
                  >
                    {enCarrito > 0 && (
                      <span className="num absolute -right-2 -top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-vino px-1.5 text-sm font-bold text-crema">
                        {enCarrito}
                      </span>
                    )}
                    <div>
                      <div className="font-semibold leading-snug">{principal}</div>
                      {detalle && <div className="text-xs text-gris">{detalle}</div>}
                    </div>
                    <div className="mt-2 flex items-end justify-between gap-2">
                      <span className="num text-lg font-bold text-vino">{formatoBs(p.precio_venta_bs)}</span>
                      <span className={`num text-xs ${p.porciones_disponibles <= 5 ? 'font-semibold text-alerta' : 'text-gris'}`}>
                        {agotado ? 'Agotado' : `Quedan ${p.porciones_disponibles}`}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
        {menu.length === 0 && <Vacio>Cargando menú…</Vacio>}
      </div>

      <Tarjeta className="h-fit p-4 lg:sticky lg:top-20">
        <div className="mb-3 grid grid-cols-2 gap-2">
          {(['MESA', 'PARA_LLEVAR'] as Modalidad[]).map((m) => (
            <button
              key={m}
              onClick={() => setModalidad(m)}
              className={`min-h-11 rounded-xl border text-sm font-semibold ${
                modalidad === m ? 'border-vino bg-vino text-crema' : 'border-linea bg-white text-tinta'
              }`}
            >
              {m === 'MESA' ? '🍽️ Mesa' : '🥡 Para llevar'}
            </button>
          ))}
        </div>

        {modalidad === 'MESA' && (
          <div className="mb-3">
            <div className="mb-1 text-xs font-semibold text-gris">Número de mesa</div>
            <div className="grid grid-cols-8 gap-1">
              {MESAS.map((n) => (
                <button
                  key={n}
                  onClick={() => setMesa(n)}
                  className={`num h-10 rounded-lg text-sm font-bold ${mesa === n ? 'bg-terracota text-white' : 'bg-hueso text-tinta'}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="border-t border-linea pt-3">
          {unidades === 0 ? (
            <p className="py-6 text-center text-sm text-gris">Toca un producto para agregarlo</p>
          ) : (
            <ul className="space-y-2">
              {Object.entries(carrito).map(([id, cant]) => {
                const p = porId.get(id)
                if (!p) return null
                return (
                  <li key={id} className="flex items-center gap-2">
                    <div className="flex-1 text-sm leading-tight">{partirNombre(p.nombre)[0]}</div>
                    <button onClick={() => setCarrito((c) => agregar(c, id, -1))} className="h-9 w-9 rounded-lg bg-hueso text-lg font-bold" aria-label="Quitar uno">
                      −
                    </button>
                    <span className="num w-6 text-center font-bold">{cant}</span>
                    <button
                      onClick={() => setCarrito((c) => agregar(c, id, 1, p.porciones_disponibles))}
                      className="h-9 w-9 rounded-lg bg-hueso text-lg font-bold"
                      aria-label="Agregar uno"
                    >
                      +
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="mt-4 space-y-1 border-t border-linea pt-3 text-sm">
          {modalidad === 'PARA_LLEVAR' && (
            <div className="flex justify-between text-gris">
              <span>Envases (solo platos)</span>
              <span className="num">{envases}</span>
            </div>
          )}
          <div className="flex items-baseline justify-between">
            <span className="font-semibold">Total</span>
            <span className="num text-2xl font-bold text-vino">{formatoBs(totalPrevio)}</span>
          </div>
        </div>

        {error && <p className="mt-3 rounded-lg bg-alerta-suave px-3 py-2 text-sm font-medium text-alerta">⚠️ {error}</p>}

        <Boton grande className="mt-4 w-full" disabled={unidades === 0 || enviando} onClick={confirmar}>
          {enviando ? 'Registrando…' : `Confirmar pedido · ${modalidad === 'MESA' ? `Mesa ${mesa}` : 'Para llevar'}`}
        </Boton>
        {unidades > 0 && (
          <button onClick={() => setCarrito({})} className="mt-2 w-full text-xs text-gris hover:text-alerta">
            Vaciar pedido
          </button>
        )}
      </Tarjeta>
    </div>
  )
}

// ---------------------------------------------------------------------------

function ListaPedidos({
  pedidos,
  comandasPorPedido,
  platosConEnvase,
  esCaja,
  usuarioId,
  avisar,
  alCambiar,
}: {
  pedidos: Pedido[]
  comandasPorPedido: Map<string, Comanda[]>
  platosConEnvase: Set<string>
  esCaja: boolean
  usuarioId: string
  avisar: ReturnType<typeof useAvisos>
  alCambiar: () => void
}) {
  const [ocupado, setOcupado] = useState<string | null>(null)
  // Comanda «Listo» en la que la caja abrió la decisión directamente (sin solicitud del mesero)
  const [decidiendo, setDecidiendo] = useState<string | null>(null)
  // Pedido que se está cobrando en efectivo (abre el panel de cambio)
  const [enEfectivo, setEnEfectivo] = useState<Pedido | null>(null)

  const envasesDe = (c: Comanda) =>
    c.modalidad === 'PARA_LLEVAR' ? 0 : c.items_json.reduce((s, i) => (platosConEnvase.has(i.producto_id) ? s + i.cantidad : s), 0)

  async function ejecutar(id: string, fn: () => Promise<unknown>, ok: string) {
    setOcupado(id)
    try {
      await fn()
      avisar('ok', ok)
      alCambiar()
    } catch (e) {
      avisar('error', mensajeError(e))
    } finally {
      setOcupado(null)
    }
  }

  function cancelar(c: Comanda, accion: AccionCancelacion, motivoDado?: string) {
    const motivo =
      motivoDado ??
      (accion === 'SOLICITAR'
        ? window.prompt(`Motivo de cancelación de ${c.area_destino} (${c.pedido_id})`, 'Cliente canceló')
        : c.motivo_cancelacion ?? 'Autorizado en caja')
    if (motivo === null) return
    const envases = envasesDe(c)
    const textos: Record<AccionCancelacion, string> = {
      SOLICITAR: c.estado === 'Pendiente' ? 'Comanda cancelada: stock devuelto' : 'Solicitud enviada a caja',
      AUTORIZAR: `${c.area_destino} de ${c.pedido_id} descartado: insumos registrados como merma`,
      CONVERTIR_PARA_LLEVAR: `${c.pedido_id} pasa a para llevar${envases ? ` · ${envases} envase(s)` : ''}`,
    }
    void ejecutar(c.id, () => gestionarCancelacionComanda({ usuarioId, comandaId: c.id, motivo, accion }), textos[accion]).then(() =>
      setDecidiendo(null),
    )
  }

  function cobrar(p: Pedido, metodo: MetodoPago) {
    return ejecutar(
      p.id,
      () => cobrarPedido({ usuarioId, pedidoId: p.id, metodo, idempotencyKey: generarUUID() }),
      `${p.id} cobrado (${metodo === 'QR' ? 'QR' : 'efectivo'}) · ${formatoBs(p.total_bs)}`,
    )
  }

  if (pedidos.length === 0) return <Vacio>Todavía no hay pedidos en la jornada.</Vacio>

  return (
    <div>
      <Titulo>Pedidos de la jornada</Titulo>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {pedidos.map((p) => {
          const cs = comandasPorPedido.get(p.id) ?? []
          const terminado = (p.estado_preparacion === 'Entregado' && p.estado_pago === 'Pagado') || p.estado_preparacion === 'Cancelado'
          return (
            <Tarjeta key={p.id} className={`p-4 ${terminado ? 'opacity-60' : ''}`}>
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <div className="num text-lg font-bold">{p.id}</div>
                  <div className="text-sm text-gris">
                    {etiquetaModalidad(p.modalidad, p.numero_mesa)} · {formatoHora(p.created_at)}
                    {p.envases_usados > 0 && ` · ${p.envases_usados} envases`}
                  </div>
                </div>
                <div className="text-right">
                  <div className="num text-lg font-bold text-vino">{formatoBs(p.total_bs)}</div>
                  <Insignia tono={p.estado_pago === 'Pagado' ? 'ok' : 'ambar'}>{p.estado_pago === 'Pagado' ? 'Pagado' : 'Por cobrar'}</Insignia>
                </div>
              </div>

              <ul className="space-y-2">
                {cs.map((c) => (
                  <li key={c.id} className="rounded-xl bg-hueso p-2.5">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{c.area_destino === 'Cocina' ? '🍳 Cocina' : '🥤 Barra'}</span>
                      <InsigniaEstado estado={c.estado} />
                    </div>
                    <div className="text-xs text-gris">{c.items_json.map((i) => `${i.cantidad}× ${partirNombre(i.nombre)[0]}`).join(' · ')}</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {c.estado === 'Listo' && decidiendo !== c.id && (
                        <>
                          <Boton variante="exito" disabled={ocupado === c.id} onClick={() => ejecutar(c.id, () => avanzarEstadoComanda(c.id, usuarioId), `${c.area_destino} de ${p.id} entregado`)}>
                            Entregar
                          </Boton>
                          <Boton
                            variante="fantasma"
                            disabled={ocupado === c.id}
                            onClick={() => (esCaja ? setDecidiendo(c.id) : cancelar(c, 'SOLICITAR'))}
                          >
                            Cliente canceló
                          </Boton>
                        </>
                      )}
                      {(c.estado === 'Pendiente' || c.estado === 'En preparación') && (
                        <Boton variante="fantasma" disabled={ocupado === c.id} onClick={() => cancelar(c, 'SOLICITAR')}>
                          {c.estado === 'Pendiente' ? 'Cancelar' : 'Solicitar cancelación'}
                        </Boton>
                      )}
                      {(c.estado === 'Cancelacion_Solicitada' || decidiendo === c.id) &&
                        (esCaja ? (
                          <DecisionCancelacion
                            comanda={c}
                            envases={envasesDe(c)}
                            ocupado={ocupado === c.id}
                            onPasarParaLlevar={(motivo) => cancelar(c, 'CONVERTIR_PARA_LLEVAR', motivo)}
                            onDescartar={(motivo) => cancelar(c, 'AUTORIZAR', motivo)}
                            onVolver={decidiendo === c.id ? () => setDecidiendo(null) : undefined}
                          />
                        ) : (
                          <span className="text-xs text-gris">Esperando decisión de caja{c.motivo_cancelacion ? ` · ${c.motivo_cancelacion}` : ''}</span>
                        ))}
                    </div>
                  </li>
                ))}
              </ul>

              {esCaja && p.estado_pago !== 'Pagado' && p.estado_preparacion !== 'Cancelado' && (
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-linea pt-3">
                  <Boton disabled={ocupado === p.id} onClick={() => setEnEfectivo(p)}>
                    💵 Efectivo
                  </Boton>
                  <Boton disabled={ocupado === p.id} onClick={() => void cobrar(p, 'QR')}>
                    📱 QR
                  </Boton>
                </div>
              )}
            </Tarjeta>
          )
        })}
      </div>

      {enEfectivo && (
        <PanelCambio
          pedidoId={enEfectivo.id}
          detalle={etiquetaModalidad(enEfectivo.modalidad, enEfectivo.numero_mesa)}
          totalBs={Number(enEfectivo.total_bs)}
          ocupado={ocupado === enEfectivo.id}
          onCerrar={() => setEnEfectivo(null)}
          onConfirmar={() => void cobrar(enEfectivo, 'EFECTIVO').then(() => setEnEfectivo(null))}
        />
      )}
    </div>
  )
}
