// Tipos que reflejan las tablas y vistas de supabase/migrations (01–04).

export type Rol = 'mesero' | 'cajera' | 'cocina' | 'barra' | 'admin'
export type Area = 'Cocina' | 'Barra'
export type Modalidad = 'MESA' | 'PARA_LLEVAR'
export type EstadoComanda =
  | 'Pendiente'
  | 'En preparación'
  | 'Listo'
  | 'Entregado'
  | 'Cancelacion_Solicitada'
  | 'Cancelado'
export type EstadoPago = 'Pendiente' | 'Pagado' | 'Anulado'
export type MetodoPago = 'EFECTIVO' | 'QR'
export type EstadoRecomendacion = 'PENDIENTE_REVISION' | 'APROBADA' | 'AJUSTADA' | 'DESCARTADA'

export interface Usuario {
  id: string
  nombre: string
  rol: Rol
}

export interface ItemComanda {
  producto_id: string
  nombre: string
  cantidad: number
}

export interface Comanda {
  id: string
  pedido_id: string
  area_destino: Area
  modalidad: Modalidad
  numero_mesa: string | null
  envases_requeridos: number
  items_json: ItemComanda[]
  estado: EstadoComanda
  motivo_cancelacion: string | null
  en_preparacion_at: string | null
  listo_at: string | null
  created_at: string
}

export interface Pedido {
  id: string
  modalidad: Modalidad
  numero_mesa: string | null
  total_bs: number
  envases_usados: number
  estado_preparacion: string
  estado_pago: EstadoPago
  es_historico: boolean
  created_at: string
}

export interface ProductoDisponible {
  producto_id: string
  nombre: string
  categoria: 'Platos' | 'Bebidas'
  area_destino: Area
  precio_venta_bs: number
  requiere_envase_para_llevar: boolean
  porciones_disponibles: number
}

export interface ProductoRentabilidad {
  id: string
  nombre: string
  categoria: string
  area_destino: Area
  precio_venta_bs: number
  costo_actual_bs: number
  margen_actual_pct: number
  costo_anterior_bs: number
  margen_anterior_pct: number
  diff_costo_bs: number
  diff_margen_pts: number
  costo_para_llevar_bs: number
}

export interface InsumoContexto {
  insumo_id: string
  nombre: string
  unidad: 'g' | 'ml' | 'unid'
  proveedor: string | null
  costo_unitario_actual: number
  stock_actual: number
  stock_minimo: number
  stock_inicial_ref: number
  estado_stock: 'OK' | 'ALERTA'
  compra_regla_tradicional: number
  costo_regla_tradicional_bs: number
  consumo_jornada_actual: number
  merma_acumulada: number
  variacion_precio_pct: number
}

export interface Proveedor {
  id: string
  nombre: string
}

export interface Merma {
  id: string
  fecha: string
  insumo_id: string
  cantidad_perdida: number
  unidad: string
  costo_perdido_bs: number
  motivo: string
  es_historico: boolean
  created_at: string
}

export interface CompraSugerida {
  insumo_id: string
  cantidad: number
  costo_estimado_bs?: number
  nombre?: string
  unidad?: string
  justificacion?: string
}

export interface RecomendacionIA {
  id: string
  tipo: string
  origen: 'vertex_ai' | 'fallback_local'
  regla_tradicional_json: Record<string, unknown>
  recomendacion_ia_json: Record<string, unknown>
  datos_contexto_json: Record<string, unknown>
  estado: EstadoRecomendacion
  decision_admin_json: Record<string, unknown> | null
  created_at: string
}

export interface OrdenCompra {
  id: string
  recomendacion_id: string | null
  insumo_id: string
  cantidad_solicitada: number
  costo_estimado_bs: number
  estado: string
  created_at: string
}
