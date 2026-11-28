-- ============================================================================
-- 06_variacion_precio_ultimo_vs_anterior.sql | Correr después de 05
-- ----------------------------------------------------------------------------
-- Problema: en 02_vistas.sql, variacion_precio_pct comparaba el último precio
-- con el PRIMERO del historial (carne 46 → 56 = +21.74 %). La regla del reto es
-- último vs ANTERIOR (48 → 56 = +16.67 %). Solo cambia esa columna; el resto de
-- la vista queda idéntico (CREATE OR REPLACE exige mismas columnas y orden).
-- ============================================================================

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
      (MAX(precio_unitario_bs) FILTER (WHERE rn = 1) - MAX(precio_unitario_bs) FILTER (WHERE rn = 2))
      / NULLIF(MAX(precio_unitario_bs) FILTER (WHERE rn = 2), 0) * 100, 2
    )
    FROM (
      SELECT precio_unitario_bs,
             ROW_NUMBER() OVER (ORDER BY fecha DESC, created_at DESC) AS rn
      FROM precios_historicos ph
      WHERE ph.insumo_id = i.id
    ) sub
  ), 0) AS variacion_precio_pct
FROM insumos i
LEFT JOIN proveedores pr ON pr.id = i.proveedor_id
WHERE i.activo = TRUE;

GRANT SELECT ON v_contexto_ia_insumos TO anon, authenticated;
