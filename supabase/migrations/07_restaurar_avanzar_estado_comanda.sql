-- ============================================================================
-- 07_restaurar_avanzar_estado_comanda.sql | Correr después de 06
-- ----------------------------------------------------------------------------
-- Problema: en el proyecto de Supabase no existía
-- avanzar_estado_comanda(p_comanda_id UUID, p_usuario_id UUID) → Cocina y Barra
-- mostraban "La función no existe" al pulsar «Empezar» / «Marcar listo» y el
-- mesero no podía «Entregar». Se recrea igual que en 03_funciones_y_seed.sql.
-- Se puede correr varias veces sin error.
-- ============================================================================

CREATE OR REPLACE FUNCTION avanzar_estado_comanda(
  p_comanda_id UUID,
  p_usuario_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_comanda      RECORD;
  v_nuevo_estado TEXT;
  v_estado_ped   TEXT;
BEGIN
  SELECT * INTO v_comanda FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda no encontrada'; END IF;

  v_nuevo_estado := CASE v_comanda.estado
    WHEN 'Pendiente'      THEN 'En preparación'
    WHEN 'En preparación' THEN 'Listo'
    WHEN 'Listo'          THEN 'Entregado'
    ELSE v_comanda.estado
  END;

  UPDATE comandas
  SET estado = v_nuevo_estado,
      en_preparacion_at = CASE WHEN v_nuevo_estado = 'En preparación' THEN NOW() ELSE en_preparacion_at END,
      listo_at          = CASE WHEN v_nuevo_estado = 'Listo' THEN NOW() ELSE listo_at END
  WHERE id = p_comanda_id;

  SELECT
    CASE
      WHEN COUNT(*) FILTER (WHERE estado <> 'Cancelado') = 0 THEN 'Cancelado'
      WHEN BOOL_AND(estado = 'Entregado') FILTER (WHERE estado <> 'Cancelado') THEN 'Entregado'
      WHEN BOOL_AND(estado IN ('Listo', 'Entregado')) FILTER (WHERE estado <> 'Cancelado') THEN 'Listo'
      WHEN BOOL_OR(estado IN ('En preparación', 'Listo', 'Entregado')) FILTER (WHERE estado <> 'Cancelado') THEN 'En preparación'
      ELSE 'Pendiente'
    END
  INTO v_estado_ped
  FROM comandas WHERE pedido_id = v_comanda.pedido_id;

  UPDATE pedidos SET estado_preparacion = v_estado_ped WHERE id = v_comanda.pedido_id;

  RETURN jsonb_build_object('comanda_id', p_comanda_id, 'estado_comanda', v_nuevo_estado, 'estado_pedido', v_estado_ped);
END;
$$;

GRANT EXECUTE ON FUNCTION avanzar_estado_comanda(UUID, UUID) TO anon, authenticated;

-- Que PostgREST vea la función sin reiniciar
NOTIFY pgrst, 'reload schema';
