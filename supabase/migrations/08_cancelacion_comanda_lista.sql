-- ============================================================================
-- 08_cancelacion_comanda_lista.sql | Correr después de 07
-- ----------------------------------------------------------------------------
-- Caso: Cocina/Barra ya terminó la comanda (Listo) y el cliente cancela.
-- La caja decide: «Pasar para llevar» o «Descartar a mermas».
--
-- Corrige gestionar_cancelacion_comanda (misma firma, el frontend no cambia):
--  1. CONVERTIR_PARA_LLEVAR descuenta solo 1 envase por PLATO (nunca por bebida),
--     valida stock, deja el movimiento en el kardex y suma envases/costo al pedido.
--  2. Al convertir, la comanda vuelve a su estado real (Listo si ya estaba lista,
--     En preparación si no) en lugar de saltar siempre a Listo.
--  3. Después de cancelar o convertir se recalcula pedidos.estado_preparacion
--     (un pedido con todas sus comandas canceladas queda «Cancelado»).
--  4. La verificación de rol ya no deja pasar usuarios inexistentes (rol NULL).
-- Se puede correr varias veces sin error.
-- ============================================================================

-- Estado del pedido a partir de sus comandas (misma regla que avanzar_estado_comanda)
CREATE OR REPLACE FUNCTION recalcular_estado_pedido(p_pedido_id TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_estado TEXT;
BEGIN
  SELECT
    CASE
      WHEN COUNT(*) FILTER (WHERE estado <> 'Cancelado') = 0 THEN 'Cancelado'
      WHEN BOOL_AND(estado = 'Entregado') FILTER (WHERE estado <> 'Cancelado') THEN 'Entregado'
      WHEN BOOL_AND(estado IN ('Listo', 'Entregado')) FILTER (WHERE estado <> 'Cancelado') THEN 'Listo'
      WHEN BOOL_OR(estado IN ('En preparación', 'Listo', 'Entregado', 'Cancelacion_Solicitada')) FILTER (WHERE estado <> 'Cancelado') THEN 'En preparación'
      ELSE 'Pendiente'
    END
  INTO v_estado
  FROM comandas WHERE pedido_id = p_pedido_id;

  UPDATE pedidos SET estado_preparacion = v_estado WHERE id = p_pedido_id;
  RETURN v_estado;
END;
$$;

CREATE OR REPLACE FUNCTION gestionar_cancelacion_comanda(
  p_usuario_id UUID,
  p_comanda_id UUID,
  p_motivo     TEXT,
  p_accion     TEXT DEFAULT 'SOLICITAR'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rol          TEXT;
  v_comanda      RECORD;
  v_item         RECORD;
  v_envase       RECORD;
  v_envases      INT := 0;
  v_estado_ped   TEXT;
  v_estado_nuevo TEXT;
BEGIN
  SELECT rol INTO v_rol FROM usuarios WHERE id = p_usuario_id AND activo = TRUE;
  IF v_rol IS NULL THEN RAISE EXCEPTION 'Usuario no válido'; END IF;

  SELECT * INTO v_comanda FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda no encontrada'; END IF;
  IF v_comanda.estado IN ('Entregado', 'Cancelado') THEN
    RAISE EXCEPTION 'La comanda ya está %', LOWER(v_comanda.estado);
  END IF;

  -- Pendiente: aún no se cocinó → se cancela y se devuelve el stock
  IF v_comanda.estado = 'Pendiente' THEN
    FOR v_item IN
      SELECT r.insumo_id, SUM(r.cantidad * (x->>'cantidad')::INT) AS devolver
      FROM jsonb_array_elements(v_comanda.items_json) x
      JOIN recetas r ON r.producto_id = (x->>'producto_id')::TEXT
      GROUP BY r.insumo_id
    LOOP
      UPDATE insumos SET stock_actual = stock_actual + v_item.devolver, updated_at = NOW() WHERE id = v_item.insumo_id;
      INSERT INTO movimientos_inventario (insumo_id, tipo, cantidad_cambio, stock_anterior, stock_nuevo, referencia_id, usuario_id)
      SELECT id, 'cancelacion', v_item.devolver, stock_actual - v_item.devolver, stock_actual, v_comanda.pedido_id, p_usuario_id
      FROM insumos WHERE id = v_item.insumo_id;
    END LOOP;

    UPDATE comandas SET estado = 'Cancelado', motivo_cancelacion = p_motivo, cancelacion_solicitada_por = p_usuario_id
    WHERE id = p_comanda_id;
    v_estado_ped := recalcular_estado_pedido(v_comanda.pedido_id);
    RETURN jsonb_build_object('resultado', 'CANCELADO_STOCK_DEVUELTO', 'estado_pedido', v_estado_ped);
  END IF;

  -- En preparación o Listo: el mesero solo solicita; decide la caja
  IF p_accion = 'SOLICITAR' THEN
    UPDATE comandas
    SET estado = 'Cancelacion_Solicitada', motivo_cancelacion = p_motivo, cancelacion_solicitada_por = p_usuario_id
    WHERE id = p_comanda_id;
    v_estado_ped := recalcular_estado_pedido(v_comanda.pedido_id);
    RETURN jsonb_build_object('resultado', 'SOLICITUD_ENVIADA_A_CAJA', 'estado_pedido', v_estado_ped);
  END IF;

  IF v_rol NOT IN ('cajera', 'admin') THEN
    RAISE EXCEPTION 'Solo Cajera o Administrador pueden decidir una cancelación ya en preparación o lista';
  END IF;

  -- Opción 1: el cliente se lo lleva → para llevar con sus envases
  IF p_accion = 'CONVERTIR_PARA_LLEVAR' THEN
    IF v_comanda.modalidad <> 'PARA_LLEVAR' THEN
      SELECT COALESCE(SUM((x->>'cantidad')::INT), 0)::INT INTO v_envases
      FROM jsonb_array_elements(v_comanda.items_json) x
      JOIN productos p ON p.id = (x->>'producto_id')::TEXT
      WHERE p.requiere_envase_para_llevar = TRUE;

      IF v_envases > 0 THEN
        SELECT id, nombre, stock_actual, costo_unitario_actual INTO v_envase
        FROM insumos WHERE es_envase_default = TRUE AND activo = TRUE LIMIT 1 FOR UPDATE;

        IF v_envase.id IS NOT NULL THEN
          IF v_envase.stock_actual < v_envases THEN
            RAISE EXCEPTION 'STOCK_INSUFICIENTE: % requiere % unid y solo quedan % unid', v_envase.nombre, v_envases, v_envase.stock_actual;
          END IF;
          UPDATE insumos SET stock_actual = stock_actual - v_envases, updated_at = NOW() WHERE id = v_envase.id;
          INSERT INTO movimientos_inventario (insumo_id, tipo, cantidad_cambio, stock_anterior, stock_nuevo, referencia_id, usuario_id)
          VALUES (v_envase.id, 'venta', -v_envases, v_envase.stock_actual, v_envase.stock_actual - v_envases, v_comanda.pedido_id, p_usuario_id);
          UPDATE pedidos
          SET envases_usados = envases_usados + v_envases,
              costo_total_bs = costo_total_bs + v_envases * v_envase.costo_unitario_actual
          WHERE id = v_comanda.pedido_id;
        END IF;
      END IF;
    END IF;

    v_estado_nuevo := CASE WHEN v_comanda.listo_at IS NOT NULL THEN 'Listo' ELSE 'En preparación' END;

    UPDATE comandas
    SET modalidad = 'PARA_LLEVAR',
        estado = v_estado_nuevo,
        envases_requeridos = envases_requeridos + v_envases,
        motivo_cancelacion = p_motivo,
        cancelacion_autorizada_por = p_usuario_id
    WHERE id = p_comanda_id;
    UPDATE pedidos SET modalidad = 'PARA_LLEVAR' WHERE id = v_comanda.pedido_id;

    v_estado_ped := recalcular_estado_pedido(v_comanda.pedido_id);
    RETURN jsonb_build_object('resultado', 'CONVERTIDO_A_PARA_LLEVAR', 'envases', v_envases, 'estado_comanda', v_estado_nuevo, 'estado_pedido', v_estado_ped);
  END IF;

  -- Opción 2: se descarta → los insumos ya descontados se registran como merma
  IF p_accion = 'AUTORIZAR' THEN
    FOR v_item IN
      SELECT r.insumo_id, i.unidad, i.costo_unitario_actual, SUM(r.cantidad * (x->>'cantidad')::INT) AS perdido
      FROM jsonb_array_elements(v_comanda.items_json) x
      JOIN recetas r ON r.producto_id = (x->>'producto_id')::TEXT
      JOIN insumos i ON i.id = r.insumo_id
      GROUP BY r.insumo_id, i.unidad, i.costo_unitario_actual
    LOOP
      INSERT INTO mermas (insumo_id, cantidad_perdida, unidad, costo_perdido_bs, motivo, reportado_por)
      VALUES (v_item.insumo_id, v_item.perdido, v_item.unidad, ROUND(v_item.perdido * v_item.costo_unitario_actual, 2),
              'Cancelación tardía (' || v_comanda.pedido_id || '): ' || p_motivo, p_usuario_id);
    END LOOP;

    UPDATE comandas
    SET estado = 'Cancelado', motivo_cancelacion = p_motivo, cancelacion_autorizada_por = p_usuario_id
    WHERE id = p_comanda_id;
    v_estado_ped := recalcular_estado_pedido(v_comanda.pedido_id);
    RETURN jsonb_build_object('resultado', 'CANCELADO_ENVIADO_A_MERMAS', 'estado_pedido', v_estado_ped);
  END IF;

  RAISE EXCEPTION 'Acción no válida: %', p_accion;
END;
$$;

GRANT EXECUTE ON FUNCTION gestionar_cancelacion_comanda(UUID, UUID, TEXT, TEXT) TO anon, authenticated;
REVOKE EXECUTE ON FUNCTION recalcular_estado_pedido(TEXT) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
