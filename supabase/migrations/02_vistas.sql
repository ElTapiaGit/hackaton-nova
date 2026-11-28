-- ============================================================================
-- 02_vistas.sql | Vistas dinámicas (Costos/Márgenes, Disponibilidad POS, Contexto IA)
-- ============================================================================

-- 1. Rentabilidad en tiempo real + comparación Antes vs Después
CREATE OR REPLACE VIEW v_productos_rentabilidad AS
WITH costo_envase AS (
  SELECT COALESCE(
    (SELECT costo_unitario_actual FROM insumos WHERE es_envase_default = TRUE AND activo = TRUE LIMIT 1),
    0
  ) AS costo_env
),
costos_calc AS (
  SELECT
    p.id,
    p.nombre,
    p.categoria,
    p.area_destino,
    p.precio_venta_bs,
    p.requiere_envase_para_llevar,
    p.es_recuperable,
    p.costo_anterior_bs,
    p.margen_anterior_pct,
    COALESCE(SUM(r.cantidad * i.costo_unitario_actual), 0) AS costo_exacto_bs
  FROM productos p
  LEFT JOIN recetas r ON r.producto_id = p.id
  LEFT JOIN insumos i ON i.id = r.insumo_id
  WHERE p.activo = TRUE
  GROUP BY p.id
),
redondeado AS (
  SELECT
    c.*,
    ROUND(c.costo_exacto_bs, 2) AS costo_actual_r,
    ROUND(((c.precio_venta_bs - c.costo_exacto_bs) / NULLIF(c.precio_venta_bs, 0)) * 100, 1) AS margen_actual_r,
    ROUND(COALESCE(c.costo_anterior_bs, c.costo_exacto_bs), 2) AS costo_anterior_r,
    ROUND(COALESCE(c.margen_anterior_pct, ((c.precio_venta_bs - c.costo_exacto_bs) / NULLIF(c.precio_venta_bs, 0)) * 100), 1) AS margen_anterior_r
  FROM costos_calc c
)
SELECT
  r.id,
  r.nombre,
  r.categoria,
  r.area_destino,
  r.precio_venta_bs,
  r.requiere_envase_para_llevar,
  r.es_recuperable,
  r.costo_actual_r AS costo_actual_bs,
  r.margen_actual_r AS margen_actual_pct,
  r.costo_anterior_r AS costo_anterior_bs,
  r.margen_anterior_r AS margen_anterior_pct,
  ROUND(r.costo_actual_r - r.costo_anterior_r, 2) AS diff_costo_bs,
  ROUND(r.margen_actual_r - r.margen_anterior_r, 1) AS diff_margen_pts,
  CASE
    WHEN r.requiere_envase_para_llevar THEN ROUND(r.costo_exacto_bs + ce.costo_env, 2)
    ELSE r.costo_actual_r
  END AS costo_para_llevar_bs
FROM redondeado r
CROSS JOIN costo_envase ce;

-- 2. Porciones máximas vendibles por plato según el insumo limitante
CREATE OR REPLACE VIEW v_disponibilidad_menu AS
SELECT
  p.id AS producto_id,
  p.nombre,
  p.categoria,
  p.area_destino,
  p.precio_venta_bs,
  p.requiere_envase_para_llevar,
  COALESCE(FLOOR(MIN(i.stock_actual / NULLIF(r.cantidad, 0)))::INT, 0) AS porciones_disponibles
FROM productos p
LEFT JOIN recetas r ON r.producto_id = p.id
LEFT JOIN insumos i ON i.id = r.insumo_id
WHERE p.activo = TRUE
GROUP BY p.id;

-- 3. Contexto limpio para Proyecciones Inteligentes y Agente IA (sin RAG)
CREATE OR REPLACE VIEW v_contexto_ia_insumos AS
SELECT
  i.id AS insumo_id,
  i.nombre,
  i.unidad,
  pr.nombre AS proveedor,
  i.costo_unitario_actual,
  i.stock_actual,
  i.stock_minimo,
  i.stock_inicial_ref,
  CASE WHEN i.stock_actual < i.stock_minimo THEN 'ALERTA' ELSE 'OK' END AS estado_stock,
  CASE WHEN i.stock_actual < i.stock_minimo
       THEN GREATEST(i.stock_inicial_ref - i.stock_actual, 0)
       ELSE 0 END AS compra_regla_tradicional,
  CASE WHEN i.stock_actual < i.stock_minimo
       THEN ROUND(GREATEST(i.stock_inicial_ref - i.stock_actual, 0) * i.costo_unitario_actual, 2)
       ELSE 0 END AS costo_regla_tradicional_bs,
  COALESCE((
    SELECT SUM(ABS(m.cantidad_cambio))
    FROM movimientos_inventario m
    WHERE m.insumo_id = i.id AND m.tipo = 'venta'
  ), 0) AS consumo_jornada_actual,
  COALESCE((
    SELECT SUM(me.cantidad_perdida)
    FROM mermas me
    WHERE me.insumo_id = i.id
  ), 0) AS merma_acumulada,
  COALESCE((
    SELECT ROUND(
      ((MAX(CASE WHEN rn_desc = 1 THEN precio_unitario_bs END) - MAX(CASE WHEN rn_asc = 1 THEN precio_unitario_bs END))
      / NULLIF(MAX(CASE WHEN rn_asc = 1 THEN precio_unitario_bs END), 0)) * 100, 2
    )
    FROM (
      SELECT precio_unitario_bs,
             ROW_NUMBER() OVER (ORDER BY fecha ASC, created_at ASC) AS rn_asc,
             ROW_NUMBER() OVER (ORDER BY fecha DESC, created_at DESC) AS rn_desc
      FROM precios_historicos ph
      WHERE ph.insumo_id = i.id
    ) sub
  ), 0) AS variacion_precio_pct
FROM insumos i
LEFT JOIN proveedores pr ON pr.id = i.proveedor_id
WHERE i.activo = TRUE;

GRANT SELECT ON v_productos_rentabilidad, v_disponibilidad_menu, v_contexto_ia_insumos TO anon, authenticated;