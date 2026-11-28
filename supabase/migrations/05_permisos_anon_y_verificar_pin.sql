-- ============================================================================
-- 05_permisos_anon_y_verificar_pin.sql | Correr después de 01–04
-- ----------------------------------------------------------------------------
-- Problema: las políticas RLS de 01 permiten leer, pero el rol `anon` no tenía
-- GRANT SELECT sobre las tablas → "permission denied for table …" en la app,
-- en las vistas y en Realtime. Además faltaba la función verificar_pin.
-- Se puede correr varias veces sin error.
-- ============================================================================

-- 1. Lectura para la app (la escritura sigue siendo solo por RPC SECURITY DEFINER)
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON
  proveedores, insumos, productos, recetas, precios_historicos,
  pedidos, detalle_pedidos, comandas, pagos, mermas,
  movimientos_inventario, proyecciones_demanda, recomendaciones_ia, ordenes_compra
TO anon, authenticated;

GRANT SELECT ON v_productos_rentabilidad, v_disponibilidad_menu, v_contexto_ia_insumos TO anon, authenticated;

-- 2. usuarios: todas las columnas MENOS pin (por eso select('*') falla a propósito)
REVOKE SELECT ON usuarios FROM anon, authenticated;
GRANT SELECT (id, nombre, rol, activo, created_at) ON usuarios TO anon, authenticated;

-- 3. Login de perfil por PIN sin exponer la columna pin
CREATE OR REPLACE FUNCTION verificar_pin(p_usuario_id UUID, p_pin TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM usuarios
    WHERE id = p_usuario_id AND activo = TRUE AND pin = p_pin
  );
$$;

GRANT EXECUTE ON FUNCTION verificar_pin(UUID, TEXT) TO anon, authenticated;

-- 4. Que PostgREST vea la función nueva sin reiniciar
NOTIFY pgrst, 'reload schema';
