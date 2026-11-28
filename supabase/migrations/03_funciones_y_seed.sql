-- ============================================================================
-- 03_funciones_y_seed.sql | Motor ACID Determinista + Seed Oficial Silpanchería
-- ============================================================================

-- 1. CREAR PEDIDO ATÓMICO (Idempotencia + FOR UPDATE + Split Cocina/Barra + Envases)
CREATE OR REPLACE FUNCTION crear_pedido_atomico(
  p_usuario_id      UUID,
  p_modalidad       TEXT,
  p_numero_mesa     TEXT,
  p_items           JSONB,
  p_idempotency_key UUID DEFAULT gen_random_uuid()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rol               TEXT;
  v_pedido_existente  TEXT;
  v_pedido_id         TEXT;
  v_total_bs          NUMERIC(12,2) := 0;
  v_costo_total_bs    NUMERIC(12,4) := 0;
  v_envases_total     INT := 0;
  v_envase_id         TEXT;
  v_envase_costo      NUMERIC(12,4) := 0;
  v_rec               RECORD;
  v_insumo            RECORD;
  v_area              RECORD;
  v_items_area        JSONB;
  v_envases_area      INT;
  v_estado_pago       TEXT;
BEGIN
  SELECT rol INTO v_rol FROM usuarios WHERE id = p_usuario_id AND activo = TRUE;
  IF v_rol IS NULL OR v_rol NOT IN ('mesero', 'cajera', 'admin') THEN
    RAISE EXCEPTION 'Rol no autorizado para registrar pedidos';
  END IF;

  SELECT id INTO v_pedido_existente FROM pedidos WHERE idempotency_key = p_idempotency_key;
  IF v_pedido_existente IS NOT NULL THEN
    RETURN jsonb_build_object('pedido_id', v_pedido_existente, 'duplicado_evitado', true);
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El pedido debe contener al menos un producto';
  END IF;

  SELECT id, costo_unitario_actual INTO v_envase_id, v_envase_costo
  FROM insumos WHERE es_envase_default = TRUE AND activo = TRUE LIMIT 1;

  -- Bloqueo pesimista ordenado por insumo_id ASC (evita deadlocks y último plato doble)
  FOR v_rec IN
    WITH carrito AS (
      SELECT (x->>'producto_id')::TEXT AS producto_id,
             (x->>'cantidad')::INT AS cantidad
      FROM jsonb_array_elements(p_items) x
      WHERE (x->>'cantidad')::INT > 0
    ),
    consumo_recetas AS (
      SELECT r.insumo_id, SUM(r.cantidad * c.cantidad) AS total_requerido
      FROM carrito c
      JOIN recetas r ON r.producto_id = c.producto_id
      GROUP BY r.insumo_id
    ),
    consumo_envase AS (
      SELECT v_envase_id AS insumo_id, SUM(c.cantidad)::NUMERIC(12,4) AS total_requerido
      FROM carrito c
      JOIN productos p ON p.id = c.producto_id
      WHERE p_modalidad = 'PARA_LLEVAR'
        AND p.requiere_envase_para_llevar = TRUE
        AND v_envase_id IS NOT NULL
      HAVING SUM(c.cantidad) > 0
    )
    SELECT insumo_id, SUM(total_requerido) AS requerido
    FROM (SELECT * FROM consumo_recetas UNION ALL SELECT * FROM consumo_envase) u
    GROUP BY insumo_id
    ORDER BY insumo_id ASC
  LOOP
    SELECT nombre, unidad, stock_actual INTO v_insumo
    FROM insumos WHERE id = v_rec.insumo_id FOR UPDATE;

    IF v_insumo.stock_actual < v_rec.requerido THEN
      RAISE EXCEPTION 'STOCK_INSUFICIENTE: % requiere % % y solo quedan % %',
        v_insumo.nombre, v_rec.requerido, v_insumo.unidad, v_insumo.stock_actual, v_insumo.unidad;
    END IF;
  END LOOP;

  v_estado_pago := CASE WHEN p_modalidad = 'PARA_LLEVAR' AND v_rol IN ('cajera', 'admin') THEN 'Pagado' ELSE 'Pendiente' END;

  INSERT INTO pedidos (idempotency_key, modalidad, numero_mesa, estado_preparacion, estado_pago, creado_por, cobrado_por, pagado_at)
  VALUES (
    p_idempotency_key, p_modalidad,
    CASE WHEN p_modalidad = 'MESA' THEN p_numero_mesa ELSE NULL END,
    'Pendiente', v_estado_pago, p_usuario_id,
    CASE WHEN v_estado_pago = 'Pagado' THEN p_usuario_id ELSE NULL END,
    CASE WHEN v_estado_pago = 'Pagado' THEN NOW() ELSE NULL END
  )
  RETURNING id INTO v_pedido_id;

  FOR v_rec IN
    SELECT
      p.id AS producto_id,
      (x->>'cantidad')::INT AS cantidad,
      p.precio_venta_bs,
      p.requiere_envase_para_llevar,
      COALESCE((SELECT SUM(r.cantidad * i.costo_unitario_actual)
                FROM recetas r JOIN insumos i ON i.id = r.insumo_id
                WHERE r.producto_id = p.id), 0) AS costo_exacto
    FROM jsonb_array_elements(p_items) x
    JOIN productos p ON p.id = (x->>'producto_id')::TEXT
    WHERE (x->>'cantidad')::INT > 0
  LOOP
    INSERT INTO detalle_pedidos (pedido_id, producto_id, cantidad, precio_unit_snapshot, costo_unit_snapshot, subtotal_bs)
    VALUES (v_pedido_id, v_rec.producto_id, v_rec.cantidad, v_rec.precio_venta_bs, v_rec.costo_exacto, v_rec.precio_venta_bs * v_rec.cantidad);

    v_total_bs := v_total_bs + (v_rec.precio_venta_bs * v_rec.cantidad);
    v_costo_total_bs := v_costo_total_bs + (v_rec.costo_exacto * v_rec.cantidad);
    IF p_modalidad = 'PARA_LLEVAR' AND v_rec.requiere_envase_para_llevar THEN
      v_envases_total := v_envases_total + v_rec.cantidad;
    END IF;
  END LOOP;

  UPDATE pedidos
  SET total_bs = v_total_bs,
      costo_total_bs = v_costo_total_bs + (v_envases_total * COALESCE(v_envase_costo, 0)),
      envases_usados = v_envases_total
  WHERE id = v_pedido_id;

  FOR v_rec IN
    WITH consumo_recetas AS (
      SELECT r.insumo_id, SUM(r.cantidad * dp.cantidad) AS requerido
      FROM detalle_pedidos dp
      JOIN recetas r ON r.producto_id = dp.producto_id
      WHERE dp.pedido_id = v_pedido_id
      GROUP BY r.insumo_id
    ),
    consumo_envase AS (
      SELECT v_envase_id AS insumo_id, v_envases_total::NUMERIC(12,4) AS requerido
      WHERE v_envases_total > 0 AND v_envase_id IS NOT NULL
    )
    SELECT insumo_id, SUM(requerido) AS requerido
    FROM (SELECT * FROM consumo_recetas UNION ALL SELECT * FROM consumo_envase) u
    GROUP BY insumo_id
  LOOP
    UPDATE insumos
    SET stock_actual = stock_actual - v_rec.requerido, updated_at = NOW()
    WHERE id = v_rec.insumo_id;

    INSERT INTO movimientos_inventario (insumo_id, tipo, cantidad_cambio, stock_anterior, stock_nuevo, referencia_id, usuario_id)
    SELECT id, 'venta', -v_rec.requerido, stock_actual + v_rec.requerido, stock_actual, v_pedido_id, p_usuario_id
    FROM insumos WHERE id = v_rec.insumo_id;
  END LOOP;

  FOR v_area IN
    SELECT DISTINCT p.area_destino
    FROM detalle_pedidos dp
    JOIN productos p ON p.id = dp.producto_id
    WHERE dp.pedido_id = v_pedido_id
  LOOP
    SELECT
      jsonb_agg(jsonb_build_object('producto_id', p.id, 'nombre', p.nombre, 'cantidad', dp.cantidad)),
      COALESCE(SUM(CASE WHEN p_modalidad = 'PARA_LLEVAR' AND p.requiere_envase_para_llevar THEN dp.cantidad ELSE 0 END), 0)
    INTO v_items_area, v_envases_area
    FROM detalle_pedidos dp
    JOIN productos p ON p.id = dp.producto_id
    WHERE dp.pedido_id = v_pedido_id AND p.area_destino = v_area.area_destino;

    INSERT INTO comandas (pedido_id, area_destino, modalidad, numero_mesa, envases_requeridos, items_json, estado)
    VALUES (v_pedido_id, v_area.area_destino, p_modalidad, p_numero_mesa, v_envases_area, v_items_area, 'Pendiente');
  END LOOP;

  RETURN jsonb_build_object(
    'pedido_id', v_pedido_id,
    'total_bs', v_total_bs,
    'envases_usados', v_envases_total,
    'estado_pago', v_estado_pago
  );
END;
$$;

-- 2. AVANZAR ESTADO COMANDA EN KANBAN
CREATE OR REPLACE FUNCTION avanzar_estado_comanda(
  p_comanda_id UUID,
  p_usuario_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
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

-- 3. ACTUALIZAR PRECIO DE INSUMO (Solo Admin)
CREATE OR REPLACE FUNCTION actualizar_precio_insumo(
  p_usuario_id           UUID,
  p_insumo_id            TEXT,
  p_proveedor_id         TEXT,
  p_precio_ingresado     NUMERIC,
  p_es_precio_por_kg_o_l BOOLEAN DEFAULT TRUE,
  p_observacion          TEXT DEFAULT 'Actualización de precio de proveedor'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rol         TEXT;
  v_unidad      TEXT;
  v_precio_base NUMERIC(12,4);
BEGIN
  SELECT rol INTO v_rol FROM usuarios WHERE id = p_usuario_id AND activo = TRUE;
  IF v_rol <> 'admin' THEN RAISE EXCEPTION 'Solo el Administrador puede actualizar precios'; END IF;

  SELECT unidad INTO v_unidad FROM insumos WHERE id = p_insumo_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insumo no encontrado'; END IF;

  v_precio_base := CASE
    WHEN p_es_precio_por_kg_o_l AND v_unidad IN ('g', 'ml') THEN ROUND(p_precio_ingresado / 1000.0, 4)
    ELSE ROUND(p_precio_ingresado, 4)
  END;

  UPDATE productos p
  SET costo_anterior_bs = v.costo_actual_bs,
      margen_anterior_pct = v.margen_actual_pct
  FROM v_productos_rentabilidad v
  WHERE p.id = v.id
    AND EXISTS (SELECT 1 FROM recetas r WHERE r.producto_id = p.id AND r.insumo_id = p_insumo_id);

  UPDATE insumos
  SET costo_unitario_actual = v_precio_base,
      proveedor_id = COALESCE(p_proveedor_id, proveedor_id),
      updated_at = NOW()
  WHERE id = p_insumo_id;

  INSERT INTO precios_historicos (insumo_id, proveedor_id, fecha, precio_unitario_bs, unidad, observacion, registrado_por)
  VALUES (p_insumo_id, p_proveedor_id, CURRENT_DATE, v_precio_base, v_unidad, p_observacion, p_usuario_id);

  RETURN jsonb_build_object('insumo_id', p_insumo_id, 'precio_unitario_base', v_precio_base, 'unidad', v_unidad);
END;
$$;

-- 4. COBRAR PEDIDO (Solo Cajera o Admin - Mesero prohibido)
CREATE OR REPLACE FUNCTION cobrar_pedido(
  p_usuario_id      UUID,
  p_pedido_id       TEXT,
  p_metodo          TEXT,
  p_idempotency_key UUID DEFAULT gen_random_uuid()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rol   TEXT;
  v_total NUMERIC(12,2);
  v_pago  TEXT;
BEGIN
  SELECT rol INTO v_rol FROM usuarios WHERE id = p_usuario_id AND activo = TRUE;
  IF v_rol NOT IN ('cajera', 'admin') THEN
    RAISE EXCEPTION 'ACCESO_DENEGADO: El mesero no puede cobrar ni cerrar caja';
  END IF;

  SELECT estado_pago, total_bs INTO v_pago, v_total FROM pedidos WHERE id = p_pedido_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido no encontrado'; END IF;
  IF v_pago = 'Pagado' THEN
    RETURN jsonb_build_object('pedido_id', p_pedido_id, 'mensaje', 'Pedido ya pagado');
  END IF;

  INSERT INTO pagos (pedido_id, idempotency_key, metodo, monto_bs, cobrado_por)
  VALUES (p_pedido_id, p_idempotency_key, p_metodo, v_total, p_usuario_id)
  ON CONFLICT (idempotency_key) DO NOTHING;

  UPDATE pedidos SET estado_pago = 'Pagado', cobrado_por = p_usuario_id, pagado_at = NOW()
  WHERE id = p_pedido_id;

  RETURN jsonb_build_object('pedido_id', p_pedido_id, 'monto_cobrado_bs', v_total, 'estado_pago', 'Pagado');
END;
$$;

-- 5. REGISTRAR MERMA / ACCIDENTE (Ej. huevos rotos en cocina)
CREATE OR REPLACE FUNCTION registrar_merma(
  p_usuario_id UUID,
  p_insumo_id  TEXT,
  p_cantidad   NUMERIC,
  p_motivo     TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_insumo   RECORD;
  v_merma_id TEXT;
  v_nuevo    NUMERIC(12,4);
BEGIN
  SELECT * INTO v_insumo FROM insumos WHERE id = p_insumo_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insumo no encontrado'; END IF;

  v_nuevo := GREATEST(v_insumo.stock_actual - p_cantidad, 0);

  UPDATE insumos SET stock_actual = v_nuevo, updated_at = NOW() WHERE id = p_insumo_id;

  INSERT INTO mermas (insumo_id, cantidad_perdida, unidad, costo_perdido_bs, motivo, reportado_por)
  VALUES (p_insumo_id, p_cantidad, v_insumo.unidad, ROUND(p_cantidad * v_insumo.costo_unitario_actual, 2), p_motivo, p_usuario_id)
  RETURNING id INTO v_merma_id;

  INSERT INTO movimientos_inventario (insumo_id, tipo, cantidad_cambio, stock_anterior, stock_nuevo, referencia_id, usuario_id)
  VALUES (p_insumo_id, 'merma', -(v_insumo.stock_actual - v_nuevo), v_insumo.stock_actual, v_nuevo, v_merma_id, p_usuario_id);

  RETURN jsonb_build_object(
    'merma_id', v_merma_id,
    'stock_nuevo', v_nuevo,
    'alerta_stock', (v_nuevo < v_insumo.stock_minimo)
  );
END;
$$;

-- 6. CANCELACIÓN INTELIGENTE (Mesero solo solicita si ya está en preparación)
CREATE OR REPLACE FUNCTION gestionar_cancelacion_comanda(
  p_usuario_id UUID,
  p_comanda_id UUID,
  p_motivo     TEXT,
  p_accion     TEXT DEFAULT 'SOLICITAR'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rol       TEXT;
  v_comanda   RECORD;
  v_item      RECORD;
  v_envase_id TEXT;
BEGIN
  SELECT rol INTO v_rol FROM usuarios WHERE id = p_usuario_id AND activo = TRUE;
  SELECT * INTO v_comanda FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda no encontrada'; END IF;

  IF v_comanda.estado = 'Pendiente' THEN
    FOR v_item IN
      SELECT r.insumo_id, SUM(r.cantidad * (x->>'cantidad')::INT) AS devolver
      FROM jsonb_array_elements(v_comanda.items_json) x
      JOIN recetas r ON r.producto_id = (x->>'producto_id')::TEXT
      GROUP BY r.insumo_id
    LOOP
      UPDATE insumos SET stock_actual = stock_actual + v_item.devolver WHERE id = v_item.insumo_id;
      INSERT INTO movimientos_inventario (insumo_id, tipo, cantidad_cambio, stock_anterior, stock_nuevo, referencia_id, usuario_id)
      SELECT id, 'cancelacion', v_item.devolver, stock_actual - v_item.devolver, stock_actual, v_comanda.pedido_id, p_usuario_id
      FROM insumos WHERE id = v_item.insumo_id;
    END LOOP;

    UPDATE comandas SET estado = 'Cancelado', motivo_cancelacion = p_motivo, cancelacion_solicitada_por = p_usuario_id
    WHERE id = p_comanda_id;
    RETURN jsonb_build_object('resultado', 'CANCELADO_STOCK_DEVUELTO');
  END IF;

  IF p_accion = 'SOLICITAR' THEN
    UPDATE comandas
    SET estado = 'Cancelacion_Solicitada', motivo_cancelacion = p_motivo, cancelacion_solicitada_por = p_usuario_id
    WHERE id = p_comanda_id;
    RETURN jsonb_build_object('resultado', 'SOLICITUD_ENVIADA_A_CAJA');
  END IF;

  IF v_rol NOT IN ('cajera', 'admin') THEN
    RAISE EXCEPTION 'Solo Cajera o Administrador pueden autorizar cancelaciones en preparación';
  END IF;

  IF p_accion = 'CONVERTIR_PARA_LLEVAR' THEN
    SELECT id INTO v_envase_id FROM insumos WHERE es_envase_default = TRUE AND activo = TRUE LIMIT 1;
    IF v_envase_id IS NOT NULL AND v_comanda.area_destino = 'Cocina' THEN
      UPDATE insumos SET stock_actual = GREATEST(stock_actual - (
        SELECT COALESCE(SUM((x->>'cantidad')::INT), 0) FROM jsonb_array_elements(v_comanda.items_json) x
      ), 0) WHERE id = v_envase_id;
    END IF;
    UPDATE comandas SET modalidad = 'PARA_LLEVAR', estado = 'Listo', cancelacion_autorizada_por = p_usuario_id WHERE id = p_comanda_id;
    UPDATE pedidos SET modalidad = 'PARA_LLEVAR' WHERE id = v_comanda.pedido_id;
    RETURN jsonb_build_object('resultado', 'CONVERTIDO_A_PARA_LLEVAR');
  END IF;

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

  UPDATE comandas SET estado = 'Cancelado', cancelacion_autorizada_por = p_usuario_id WHERE id = p_comanda_id;
  RETURN jsonb_build_object('resultado', 'CANCELADO_ENVIADO_A_MERMAS');
END;
$$;

-- 7. DECISIÓN HUMANA SOBRE RECOMENDACIÓN IA (Human-in-the-loop)
CREATE OR REPLACE FUNCTION decidir_recomendacion_ia(
  p_usuario_id       UUID,
  p_recomendacion_id UUID,
  p_estado           TEXT,
  p_decision_json    JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rol TEXT;
  v_rec RECORD;
  v_c   RECORD;
BEGIN
  SELECT rol INTO v_rol FROM usuarios WHERE id = p_usuario_id AND activo = TRUE;
  IF v_rol <> 'admin' THEN RAISE EXCEPTION 'Solo el Administrador puede aprobar recomendaciones de IA'; END IF;

  SELECT * INTO v_rec FROM recomendaciones_ia WHERE id = p_recomendacion_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recomendación no encontrada'; END IF;

  UPDATE recomendaciones_ia
  SET estado = p_estado, decision_admin_json = p_decision_json, revisado_por = p_usuario_id, revisado_at = NOW()
  WHERE id = p_recomendacion_id;

  IF p_estado IN ('APROBADA', 'AJUSTADA') AND jsonb_typeof(p_decision_json->'compras') = 'array' THEN
    FOR v_c IN SELECT * FROM jsonb_array_elements(p_decision_json->'compras') AS elem
    LOOP
      INSERT INTO ordenes_compra (recomendacion_id, insumo_id, proveedor_id, cantidad_solicitada, costo_estimado_bs, aprobado_por)
      SELECT p_recomendacion_id, i.id, i.proveedor_id,
             (v_c.elem->>'cantidad')::NUMERIC,
             ROUND((v_c.elem->>'cantidad')::NUMERIC * i.costo_unitario_actual, 2),
             p_usuario_id
      FROM insumos i WHERE i.id = (v_c.elem->>'insumo_id')::TEXT;
    END LOOP;
  END IF;

  RETURN jsonb_build_object('recomendacion_id', p_recomendacion_id, 'estado', p_estado);
END;
$$;

-- 8. RESET DEMO OFICIAL (Seed exacto sin trampas)
CREATE OR REPLACE FUNCTION reset_demo_oficial()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  TRUNCATE ordenes_compra, recomendaciones_ia, proyecciones_demanda, movimientos_inventario,
           mermas, pagos, comandas, detalle_pedidos, pedidos, precios_historicos,
           recetas, productos, insumos, proveedores RESTART IDENTITY CASCADE;

  IF NOT EXISTS (SELECT 1 FROM usuarios) THEN
    INSERT INTO usuarios (nombre, rol, pin) VALUES
      ('Carlos (Mesero)', 'mesero', '1111'),
      ('Lucía (Cajera)',  'cajera', '2222'),
      ('Mateo (Cocina)',  'cocina', '3333'),
      ('Sofía (Barra)',   'barra',  '4444'),
      ('Jhon (Admin)',    'admin',  '0000');
  END IF;

  INSERT INTO proveedores (id, nombre) VALUES
    ('PROV-01', 'Frigorífico del Valle'),
    ('PROV-02', 'Abarrotes Central'),
    ('PROV-03', 'Agrícola Quillacollo'),
    ('PROV-04', 'Avícola Tunari'),
    ('PROV-05', 'Panadería La Espiga'),
    ('PROV-06', 'Frutas del Trópico'),
    ('PROV-07', 'Embotelladora Boliviana'),
    ('PROV-08', 'EcoEmpaques SRL');

  INSERT INTO insumos (id, nombre, unidad, proveedor_id, costo_unitario_actual, stock_actual, stock_minimo, stock_inicial_ref, es_envase_default) VALUES
    ('INS-01', 'Carne de res (filete para apanar)', 'g',    'PROV-01', 0.0480, 2500, 1500, 2500, FALSE),
    ('INS-02', 'Arroz blanco',                      'g',    'PROV-02', 0.0080, 5000, 2000, 5000, FALSE),
    ('INS-03', 'Papa blanca',                       'g',    'PROV-03', 0.0060, 6000, 2500, 6000, FALSE),
    ('INS-04', 'Huevo fresco de granja',            'unid', 'PROV-04', 0.9000,   60,   24,   60, FALSE),
    ('INS-05', 'Pan molido (para apanar)',          'g',    'PROV-05', 0.0140, 2000,  800, 2000, FALSE),
    ('INS-06', 'Pan marraqueta / redondo grande',   'unid', 'PROV-05', 1.2000,   30,   12,   30, FALSE),
    ('INS-07', 'Tomate fresco (para sarza)',        'g',    'PROV-03', 0.0080, 2500, 1000, 2500, FALSE),
    ('INS-08', 'Cebolla roja (para sarza)',         'g',    'PROV-03', 0.0070, 2000,  800, 2000, FALSE),
    ('INS-09', 'Locoto fresco (para sarza)',        'g',    'PROV-03', 0.0150,  600,  200,  600, FALSE),
    ('INS-10', 'Aceite vegetal de fritura',         'ml',   'PROV-02', 0.0160, 4000, 1500, 4000, FALSE),
    ('INS-11', 'Naranja fresca para jugo',          'g',    'PROV-06', 0.0072, 3500, 2000, 3500, FALSE),
    ('INS-12', 'Soda / Gaseosa botella 500 ml',     'unid', 'PROV-07', 4.5000,   48,   20,   48, FALSE),
    ('INS-13', 'Envase desechable (solo para llevar)','unid','PROV-08',0.8000,  100,   30,  100, TRUE);

  INSERT INTO productos (id, nombre, categoria, area_destino, precio_venta_bs, requiere_envase_para_llevar, es_recuperable) VALUES
    ('PROD-01', 'Silpancho Clásico Cochabambino',                 'Platos',  'Cocina', 28.00, TRUE,  FALSE),
    ('PROD-02', 'Silpancho Especial (Doble Huevo y Extra Carne)', 'Platos',  'Cocina', 35.00, TRUE,  FALSE),
    ('PROD-03', 'Trancapecho (Silpancho en Pan)',                 'Platos',  'Cocina', 22.00, TRUE,  FALSE),
    ('PROD-04', 'Jugo de Naranja Natural (400 ml)',               'Bebidas', 'Barra',  10.00, FALSE, FALSE),
    ('PROD-05', 'Soda / Gaseosa Personal (500 ml)',               'Bebidas', 'Barra',   8.00, FALSE, TRUE);

  INSERT INTO recetas (producto_id, insumo_id, cantidad) VALUES
    ('PROD-01','INS-01',140),('PROD-01','INS-02',120),('PROD-01','INS-03',180),
    ('PROD-01','INS-04',1),  ('PROD-01','INS-05',30), ('PROD-01','INS-07',50),
    ('PROD-01','INS-08',30), ('PROD-01','INS-09',10), ('PROD-01','INS-10',35),
    ('PROD-02','INS-01',200),('PROD-02','INS-02',120),('PROD-02','INS-03',180),
    ('PROD-02','INS-04',2),  ('PROD-02','INS-05',40), ('PROD-02','INS-07',50),
    ('PROD-02','INS-08',30), ('PROD-02','INS-09',10), ('PROD-02','INS-10',40),
    ('PROD-03','INS-06',1),  ('PROD-03','INS-01',110),('PROD-03','INS-02',60),
    ('PROD-03','INS-03',80), ('PROD-03','INS-04',1),  ('PROD-03','INS-05',25),
    ('PROD-03','INS-07',30), ('PROD-03','INS-08',20), ('PROD-03','INS-09',5),
    ('PROD-03','INS-10',25),
    ('PROD-04','INS-11',500),
    ('PROD-05','INS-12',1);

  -- Sin PH-04 (el alza a 56 Bs/kg se hace en vivo)
  INSERT INTO precios_historicos (id, insumo_id, proveedor_id, fecha, precio_unitario_bs, unidad, observacion) VALUES
    ('PH-01','INS-01','PROV-01','2026-11-06',0.0460,'g',   '46.00 Bs/kg — Carne de res (inicio de mes)'),
    ('PH-02','INS-01','PROV-01','2026-11-13',0.0480,'g',   '48.00 Bs/kg — Carne de res (ajuste quincenal)'),
    ('PH-03','INS-01','PROV-01','2026-11-20',0.0480,'g',   '48.00 Bs/kg — Carne de res (estable)'),
    ('PH-05','INS-03','PROV-03','2026-11-10',0.0055,'g',   '5.50 Bs/kg — Papa blanca'),
    ('PH-06','INS-03','PROV-03','2026-11-20',0.0060,'g',   '6.00 Bs/kg — Papa blanca'),
    ('PH-07','INS-04','PROV-04','2026-11-12',0.8500,'unid','0.85 Bs/unid — Huevo fresco de granja'),
    ('PH-08','INS-04','PROV-04','2026-11-22',0.9000,'unid','0.90 Bs/unid — Huevo fresco de granja'),
    ('PH-09','INS-10','PROV-02','2026-11-15',0.0160,'ml',  '16.00 Bs/L — Aceite vegetal de fritura'),
    ('PH-10','INS-11','PROV-06','2026-11-15',0.0072,'g',   '7.20 Bs/kg — Naranja fresca para jugo');

  -- Solo PED-098 a PED-100 como historial (#101..#103 se crean en vivo)
  INSERT INTO pedidos (id, modalidad, numero_mesa, total_bs, costo_total_bs, envases_usados, estado_preparacion, estado_pago, es_historico, created_at) VALUES
    ('PED-098','MESA',       'Mesa 2', 76.00, 30.00, 0, 'Entregado', 'Pagado', TRUE, '2026-11-27 13:10:00-04'),
    ('PED-099','PARA_LLEVAR', NULL,    70.00, 32.40, 2, 'Entregado', 'Pagado', TRUE, '2026-11-27 13:25:00-04'),
    ('PED-100','MESA',       'Mesa 4', 66.00, 28.65, 0, 'Entregado', 'Pagado', TRUE, '2026-11-27 13:40:00-04');

  INSERT INTO detalle_pedidos (pedido_id, producto_id, cantidad, precio_unit_snapshot, costo_unit_snapshot, subtotal_bs) VALUES
    ('PED-098','PROD-01',2,28.00,11.40,56.00),
    ('PED-098','PROD-04',2,10.00, 3.60,20.00),
    ('PED-099','PROD-02',2,35.00,15.40,70.00),
    ('PED-100','PROD-03',3,22.00, 9.55,66.00);

  -- Mermas históricas (no se restan del stock inicial)
  INSERT INTO mermas (id, fecha, insumo_id, cantidad_perdida, unidad, costo_perdido_bs, motivo, es_historico) VALUES
    ('MER-01','2026-11-22','INS-07',250,'g',   2.00,'Tomate sobre-maduro descartado en limpieza', TRUE),
    ('MER-02','2026-11-23','INS-08',180,'g',   1.26,'Descarte de capas externas dañadas',         TRUE),
    ('MER-03','2026-11-24','INS-10',350,'ml',  5.60,'Recambio de aceite quemado en freidora',     TRUE),
    ('MER-04','2026-11-25','INS-04',  2,'unid',1.80,'Huevos quebrados durante recepción',         TRUE),
    ('MER-05','2026-11-26','INS-11',400,'g',   2.88,'Naranjas con daño en cáscara',               TRUE),
    ('MER-06','2026-11-27','INS-01',180,'g',   8.64,'Recorte de nervios y grasa no aprovechable', TRUE);

  PERFORM setval('seq_proveedores', 9,   false);
  PERFORM setval('seq_insumos',     14,  false);
  PERFORM setval('seq_productos',   6,   false);
  PERFORM setval('seq_precios',     11,  false);
  PERFORM setval('seq_mermas',      7,   false);
  PERFORM setval('seq_pedidos',     101, false);

  RETURN jsonb_build_object('ok', true, 'mensaje', 'Datos oficiales restablecidos. Próximo pedido: PED-101');
END;
$$;

GRANT EXECUTE ON FUNCTION
  crear_pedido_atomico,
  avanzar_estado_comanda,
  actualizar_precio_insumo,
  cobrar_pedido,
  registrar_merma,
  gestionar_cancelacion_comanda,
  decidir_recomendacion_ia,
  reset_demo_oficial
TO anon, authenticated;

SELECT reset_demo_oficial();