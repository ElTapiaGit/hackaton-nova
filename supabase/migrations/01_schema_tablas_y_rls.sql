-- ============================================================================
-- 01_schema_tablas_y_rls.sql | Silpanchería El Valle (Solo Tablas + RLS + Realtime)
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Secuencias para permitir nuevos datos en vivo durante la evaluación
CREATE SEQUENCE IF NOT EXISTS seq_proveedores START 9;
CREATE SEQUENCE IF NOT EXISTS seq_insumos     START 14;
CREATE SEQUENCE IF NOT EXISTS seq_productos   START 6;
CREATE SEQUENCE IF NOT EXISTS seq_precios     START 11;
CREATE SEQUENCE IF NOT EXISTS seq_mermas      START 7;
CREATE SEQUENCE IF NOT EXISTS seq_pedidos     START 101;

-- 1. USUARIOS Y ROLES
CREATE TABLE IF NOT EXISTS usuarios (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre     TEXT NOT NULL,
  rol        TEXT NOT NULL CHECK (rol IN ('mesero', 'cajera', 'cocina', 'barra', 'admin')),
  pin        TEXT NOT NULL DEFAULT '1234',
  activo     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE usuarios ENABLE ROW LEVEL SECURITY;

-- 2. PROVEEDORES (Catálogo, no es usuario)
CREATE TABLE IF NOT EXISTS proveedores (
  id         TEXT PRIMARY KEY DEFAULT ('PROV-' || LPAD(nextval('seq_proveedores')::TEXT, 2, '0')),
  nombre     TEXT NOT NULL,
  telefono   TEXT,
  activo     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE proveedores ENABLE ROW LEVEL SECURITY;

-- 3. INSUMOS E INVENTARIO (Flexible para >13 insumos)
CREATE TABLE IF NOT EXISTS insumos (
  id                    TEXT PRIMARY KEY DEFAULT ('INS-' || LPAD(nextval('seq_insumos')::TEXT, 2, '0')),
  nombre                TEXT NOT NULL,
  unidad                TEXT NOT NULL CHECK (unidad IN ('g', 'ml', 'unid')),
  proveedor_id          TEXT REFERENCES proveedores(id),
  costo_unitario_actual NUMERIC(12,4) NOT NULL CHECK (costo_unitario_actual >= 0),
  stock_actual          NUMERIC(12,4) NOT NULL CHECK (stock_actual >= 0),
  stock_minimo          NUMERIC(12,4) NOT NULL CHECK (stock_minimo >= 0),
  stock_inicial_ref     NUMERIC(12,4) NOT NULL CHECK (stock_inicial_ref >= 0),
  es_envase_default     BOOLEAN NOT NULL DEFAULT FALSE,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE insumos ENABLE ROW LEVEL SECURITY;

-- 4. MENÚ / PRODUCTOS (Flexible para >5 productos)
CREATE TABLE IF NOT EXISTS productos (
  id                          TEXT PRIMARY KEY DEFAULT ('PROD-' || LPAD(nextval('seq_productos')::TEXT, 2, '0')),
  nombre                      TEXT NOT NULL,
  categoria                   TEXT NOT NULL CHECK (categoria IN ('Platos', 'Bebidas')),
  area_destino                TEXT NOT NULL CHECK (area_destino IN ('Cocina', 'Barra')),
  precio_venta_bs             NUMERIC(12,2) NOT NULL CHECK (precio_venta_bs > 0),
  requiere_envase_para_llevar BOOLEAN NOT NULL DEFAULT TRUE,
  es_recuperable              BOOLEAN NOT NULL DEFAULT FALSE,
  costo_anterior_bs           NUMERIC(12,4),
  margen_anterior_pct         NUMERIC(6,2),
  activo                      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE productos ENABLE ROW LEVEL SECURITY;

-- 5. RECETAS (Relación N:M dinámica)
CREATE TABLE IF NOT EXISTS recetas (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  producto_id TEXT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  insumo_id   TEXT NOT NULL REFERENCES insumos(id) ON DELETE RESTRICT,
  cantidad    NUMERIC(12,4) NOT NULL CHECK (cantidad > 0),
  UNIQUE (producto_id, insumo_id)
);
ALTER TABLE recetas ENABLE ROW LEVEL SECURITY;

-- 6. PRECIOS HISTÓRICOS
CREATE TABLE IF NOT EXISTS precios_historicos (
  id                 TEXT PRIMARY KEY DEFAULT ('PH-' || LPAD(nextval('seq_precios')::TEXT, 2, '0')),
  insumo_id          TEXT NOT NULL REFERENCES insumos(id),
  proveedor_id       TEXT REFERENCES proveedores(id),
  fecha              DATE NOT NULL DEFAULT CURRENT_DATE,
  precio_unitario_bs NUMERIC(12,4) NOT NULL CHECK (precio_unitario_bs >= 0),
  unidad             TEXT NOT NULL,
  observacion        TEXT,
  registrado_por     UUID REFERENCES usuarios(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE precios_historicos ENABLE ROW LEVEL SECURITY;

-- 7. PEDIDOS (Separa estado operativo y financiero)
CREATE TABLE IF NOT EXISTS pedidos (
  id                 TEXT PRIMARY KEY DEFAULT ('PED-' || LPAD(nextval('seq_pedidos')::TEXT, 3, '0')),
  idempotency_key    UUID UNIQUE,
  modalidad          TEXT NOT NULL CHECK (modalidad IN ('MESA', 'PARA_LLEVAR')),
  numero_mesa        TEXT,
  total_bs           NUMERIC(12,2) NOT NULL DEFAULT 0,
  costo_total_bs     NUMERIC(12,4) NOT NULL DEFAULT 0,
  envases_usados     INT NOT NULL DEFAULT 0,
  estado_preparacion TEXT NOT NULL DEFAULT 'Pendiente'
                     CHECK (estado_preparacion IN ('Pendiente', 'En preparación', 'Listo', 'Entregado', 'Cancelado')),
  estado_pago        TEXT NOT NULL DEFAULT 'Pendiente'
                     CHECK (estado_pago IN ('Pendiente', 'Pagado', 'Anulado')),
  es_historico       BOOLEAN NOT NULL DEFAULT FALSE,
  creado_por         UUID REFERENCES usuarios(id),
  cobrado_por        UUID REFERENCES usuarios(id),
  pagado_at          TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;

-- 8. DETALLE DE PEDIDOS (Congela precio y costo snapshot)
CREATE TABLE IF NOT EXISTS detalle_pedidos (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id            TEXT NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  producto_id          TEXT NOT NULL REFERENCES productos(id),
  cantidad             INT NOT NULL CHECK (cantidad > 0),
  precio_unit_snapshot NUMERIC(12,2) NOT NULL,
  costo_unit_snapshot  NUMERIC(12,4) NOT NULL,
  subtotal_bs          NUMERIC(12,2) NOT NULL
);
ALTER TABLE detalle_pedidos ENABLE ROW LEVEL SECURITY;

-- 9. COMANDAS (Kanban Cocina / Barra + Cancelaciones)
CREATE TABLE IF NOT EXISTS comandas (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id                  TEXT NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  area_destino               TEXT NOT NULL CHECK (area_destino IN ('Cocina', 'Barra')),
  modalidad                  TEXT NOT NULL,
  numero_mesa                TEXT,
  envases_requeridos         INT NOT NULL DEFAULT 0,
  items_json                 JSONB NOT NULL,
  estado                     TEXT NOT NULL DEFAULT 'Pendiente'
                             CHECK (estado IN ('Pendiente', 'En preparación', 'Listo', 'Entregado', 'Cancelacion_Solicitada', 'Cancelado')),
  motivo_cancelacion         TEXT,
  cancelacion_solicitada_por UUID REFERENCES usuarios(id),
  cancelacion_autorizada_por UUID REFERENCES usuarios(id),
  en_preparacion_at          TIMESTAMPTZ,
  listo_at                   TIMESTAMPTZ,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE comandas ENABLE ROW LEVEL SECURITY;

-- 10. PAGOS (Solo Cajera / Admin)
CREATE TABLE IF NOT EXISTS pagos (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id       TEXT NOT NULL REFERENCES pedidos(id),
  idempotency_key UUID UNIQUE,
  metodo          TEXT NOT NULL CHECK (metodo IN ('EFECTIVO', 'QR')),
  monto_bs        NUMERIC(12,2) NOT NULL CHECK (monto_bs > 0),
  cobrado_por     UUID REFERENCES usuarios(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE pagos ENABLE ROW LEVEL SECURITY;

-- 11. MERMAS E INCIDENCIAS (Ej. huevos rotos, recortes)
CREATE TABLE IF NOT EXISTS mermas (
  id               TEXT PRIMARY KEY DEFAULT ('MER-' || LPAD(nextval('seq_mermas')::TEXT, 2, '0')),
  fecha            DATE NOT NULL DEFAULT CURRENT_DATE,
  insumo_id        TEXT NOT NULL REFERENCES insumos(id),
  cantidad_perdida NUMERIC(12,4) NOT NULL CHECK (cantidad_perdida > 0),
  unidad           TEXT NOT NULL,
  costo_perdido_bs NUMERIC(12,2) NOT NULL DEFAULT 0,
  motivo           TEXT NOT NULL,
  es_historico     BOOLEAN NOT NULL DEFAULT FALSE,
  reportado_por    UUID REFERENCES usuarios(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE mermas ENABLE ROW LEVEL SECURITY;

-- 12. KARDEX / MOVIMIENTOS DE INVENTARIO
CREATE TABLE IF NOT EXISTS movimientos_inventario (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  insumo_id       TEXT NOT NULL REFERENCES insumos(id),
  tipo            TEXT NOT NULL CHECK (tipo IN ('venta', 'merma', 'compra', 'cancelacion', 'ajuste')),
  cantidad_cambio NUMERIC(12,4) NOT NULL,
  stock_anterior  NUMERIC(12,4) NOT NULL,
  stock_nuevo     NUMERIC(12,4) NOT NULL,
  referencia_id   TEXT,
  usuario_id      UUID REFERENCES usuarios(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE movimientos_inventario ENABLE ROW LEVEL SECURITY;

-- 13. PROYECCIONES INTELIGENTES DE DEMANDA
CREATE TABLE IF NOT EXISTS proyecciones_demanda (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha_objetivo       DATE NOT NULL DEFAULT (CURRENT_DATE + 1),
  producto_id          TEXT REFERENCES productos(id),
  unidades_proyectadas INT NOT NULL CHECK (unidades_proyectadas >= 0),
  metodo               TEXT NOT NULL CHECK (metodo IN ('tradicional', 'ia')),
  confianza_pct        NUMERIC(5,2),
  supuestos            TEXT,
  detalle_insumos_json JSONB,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE proyecciones_demanda ENABLE ROW LEVEL SECURITY;

-- 14. RECOMENDACIONES DE IA (Human-in-the-loop)
CREATE TABLE IF NOT EXISTS recomendaciones_ia (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo                   TEXT NOT NULL CHECK (tipo IN ('COMPRA_INTELIGENTE', 'IMPACTO_PRECIO', 'PROYECCION_DEMANDA', 'ANOMALIA_MERMA')),
  origen                 TEXT NOT NULL CHECK (origen IN ('vertex_ai', 'fallback_local')),
  regla_tradicional_json JSONB NOT NULL,
  recomendacion_ia_json  JSONB NOT NULL,
  datos_contexto_json    JSONB NOT NULL,
  estado                 TEXT NOT NULL DEFAULT 'PENDIENTE_REVISION'
                         CHECK (estado IN ('PENDIENTE_REVISION', 'APROBADA', 'AJUSTADA', 'DESCARTADA')),
  decision_admin_json    JSONB,
  revisado_por           UUID REFERENCES usuarios(id),
  revisado_at            TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE recomendaciones_ia ENABLE ROW LEVEL SECURITY;

-- 15. ÓRDENES DE COMPRA SUGERIDAS
CREATE TABLE IF NOT EXISTS ordenes_compra (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recomendacion_id    UUID REFERENCES recomendaciones_ia(id),
  insumo_id           TEXT NOT NULL REFERENCES insumos(id),
  proveedor_id        TEXT REFERENCES proveedores(id),
  cantidad_solicitada NUMERIC(12,4) NOT NULL CHECK (cantidad_solicitada > 0),
  costo_estimado_bs   NUMERIC(12,2) NOT NULL,
  estado              TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'RECIBIDA', 'CANCELADA')),
  aprobado_por        UUID REFERENCES usuarios(id),
  recibido_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE ordenes_compra ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- POLÍTICAS RLS (Lectura para la app/Realtime + alta de catálogos nuevos)
-- ============================================================================
CREATE POLICY "lectura_usuarios"       ON usuarios               FOR SELECT USING (true);
CREATE POLICY "lectura_proveedores"    ON proveedores            FOR SELECT USING (true);
CREATE POLICY "lectura_insumos"        ON insumos                FOR SELECT USING (true);
CREATE POLICY "lectura_productos"      ON productos              FOR SELECT USING (true);
CREATE POLICY "lectura_recetas"        ON recetas                FOR SELECT USING (true);
CREATE POLICY "lectura_precios"        ON precios_historicos     FOR SELECT USING (true);
CREATE POLICY "lectura_pedidos"        ON pedidos                FOR SELECT USING (true);
CREATE POLICY "lectura_detalle"        ON detalle_pedidos        FOR SELECT USING (true);
CREATE POLICY "lectura_comandas"       ON comandas               FOR SELECT USING (true);
CREATE POLICY "lectura_pagos"          ON pagos                  FOR SELECT USING (true);
CREATE POLICY "lectura_mermas"         ON mermas                 FOR SELECT USING (true);
CREATE POLICY "lectura_movimientos"    ON movimientos_inventario FOR SELECT USING (true);
CREATE POLICY "lectura_proyecciones"   ON proyecciones_demanda   FOR SELECT USING (true);
CREATE POLICY "lectura_ia"             ON recomendaciones_ia     FOR SELECT USING (true);
CREATE POLICY "lectura_ordenes"        ON ordenes_compra         FOR SELECT USING (true);

CREATE POLICY "insert_proveedores"     ON proveedores            FOR INSERT WITH CHECK (true);
CREATE POLICY "insert_insumos"         ON insumos                FOR INSERT WITH CHECK (true);
CREATE POLICY "insert_productos"       ON productos              FOR INSERT WITH CHECK (true);
CREATE POLICY "insert_recetas"         ON recetas                FOR INSERT WITH CHECK (true);
CREATE POLICY "write_proyecciones"     ON proyecciones_demanda   FOR ALL    USING (true) WITH CHECK (true);
CREATE POLICY "insert_ia"              ON recomendaciones_ia     FOR INSERT WITH CHECK (true);

-- ============================================================================
-- ACTIVACIÓN DE SUPABASE REALTIME (Sin bloque DO $$)
-- ============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE
  pedidos,
  comandas,
  insumos,
  productos,
  mermas,
  recomendaciones_ia,
  proyecciones_demanda;