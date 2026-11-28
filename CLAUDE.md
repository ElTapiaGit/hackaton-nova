# CLAUDE.md — Silpanchería El Valle (Hackathon Cochabamba)

Contexto del proyecto para Claude Code. Léelo completo antes de tocar código.

## 1. Qué estamos construyendo

MVP funcional para "Silpanchería El Valle" (Cochabamba) que conecta el flujo completo:
**pedido → enrutamiento a Cocina/Barra → descuento automático de inventario por receta → costo y margen en tiempo real → recomendación de IA revisable por el administrador.**

Problema de fondo: ceguera operativa y financiera (no saben cuánto ganan cuando sube un insumo, se quedan sin stock en hora pico, platos y bebidas se mezclan, mermas invisibles).

**Plazos y reglas del evento (críticos)**
- Congelamiento de código: **sábado 28 de noviembre de 2026 a las 12:00** (hora de Bolivia, UTC−4).
- Commits pequeños y continuos (el jurado revisa el historial; prohibido un solo commit grande al final). Formato: `feat:`, `fix:`, `test:`, `docs:`, `chore:`. Push después de cada commit.
- Antes de las 12:00: `git tag v1.0-entrega` y push.
- Pitch: 3 min de demo en vivo + 2 min de preguntas. Cualquier miembro debe poder explicar el código.
- Entregables: repositorio, README.md (instalación y ejecución en ≤3 comandos), app funcional, video o capturas de respaldo (enlace en el README, no el archivo en el repo), presentación de máximo 5 diapositivas, Declaración de Uso de IA.

**Rúbrica (100 + 5):** Prototipo e ingeniería 25 · IA y comparación con método tradicional 25 (17 implementación y evidencia + 8 comparación; primer criterio de desempate) · Problema e impacto local 20 · Demo y defensa 10 · Uso responsable de datos e IA 10 · Viabilidad 10 · Bono +5 (sin internet, inglés o técnica avanzada de IA con mejora medida). Con Supabase el bono más barato es la interfaz ES/EN.

## 2. Stack

- **Frontend:** React + Vite + Tailwind CSS. Tests con **Vitest**. Interfaz en español.
- **Backend:** Supabase (PostgreSQL + Realtime + funciones RPC en SQL + Edge Functions).
- **IA:** Vertex AI (Gemini) llamado desde una **Edge Function**, con respaldo local (`origen = 'fallback_local'`) si falla o no hay internet.
- **Sin RAG.** Los datos son tablas pequeñas que caben enteras en el prompt; la IA lee vistas de solo lectura.

## 3. Estructura del repositorio

```
/
├─ CLAUDE.md
├─ README.md
├─ DECLARACION_USO_IA.md
├─ .env.example                 VITE_SUPABASE_URL=, VITE_SUPABASE_ANON_KEY=
├─ client/                      React + Vite + Tailwind
│  └─ src/
│     ├─ vistas/                Mesero, Cocina, Barra, Admin (+ selector de perfil con PIN)
│     ├─ componentes/           TarjetaComanda, TablaInventario, PanelIA, QRConexion…
│     └─ lib/                   supabase.ts, rpc.ts, realtime.ts, uuid.ts, formato.ts
├─ supabase/
│  ├─ migrations/
│  │  ├─ 01_schema_tablas_y_rls.sql
│  │  ├─ 02_vistas.sql
│  │  ├─ 03_funciones_y_seed.sql
│  │  └─ 04_correcciones.sql   (correr después de 01–03)
│  └─ functions/recomendar/     Edge Function: regla tradicional + Vertex AI + respaldo local
└─ docs/                        requerimientos, presentación, capturas
```

Comandos: `npm install` · `npm run dev` (Vite con `--host` para que entren las tablets) · `npm test` · `npm run build`.

## 4. Perfiles y pantallas

| Perfil (rol en BD) | Hace | No puede |
|---|---|---|
| Mesero (`mesero`) | Toma pedidos Mesa / Para llevar, ve total, entrega pedidos, solicita cancelaciones | Cobrar |
| Cajera (`cajera`) | Todo lo del mesero + cobrar (EFECTIVO/QR) + autorizar cancelaciones tardías | Cambiar precios |
| Cocina (`cocina`) | Ve solo platos (PROD-01..03), avanza Pendiente → En preparación → Listo | — |
| Barra (`barra`) | Ve solo bebidas (PROD-04, 05), mismo flujo | — |
| Admin (`admin`) | Ventas, inventario y alertas, costos y márgenes, cambio de precios, mermas, aprobar/ajustar/descartar IA, reset de la demo | — |

Usuarios del seed (PIN): Carlos mesero 1111 · Lucía cajera 2222 · Mateo cocina 3333 · Sofía barra 4444 · Jhon admin 0000.

Boceto de las 4 pantallas: https://claude.ai/artifact/A8jvT4N1dR3B9CmgKp449y
Documento de requerimientos (IDs RF-*, RN-*, RIA-*, RNF-*, RO-*): https://claude.ai/artifact/4wBrPmJK3Gayp81yV2QpHU

## 5. Reglas deterministas (NUNCA con IA, NUNCA recalcular dinero en JS)

Toda la lógica de dinero e inventario vive en PostgreSQL. El frontend **solo llama RPC y lee vistas**; no recalcula costos, márgenes ni stock.

- Enrutamiento: `productos.area_destino` (Platos → Cocina, Bebidas → Barra).
- Descuento por receta al **confirmar** el pedido, todo o nada (transacción con `FOR UPDATE`).
- Envases (INS-13): solo en PARA_LLEVAR, 1 por plato (`requiere_envase_para_llevar`), nunca por bebida.
- Costo = Σ cantidad × costo unitario vigente; margen = (precio − costo) / precio × 100. El margen oficial **no incluye** el envase; `costo_para_llevar_bs` lo muestra aparte.
- Redondeo: Bs a 2 decimales (mitad hacia arriba: 10.425 → 10.43), márgenes a 1 decimal. Mostrar los valores ya redondeados que devuelven las vistas.
- Alerta: `stock_actual < stock_minimo`.
- Precios se ingresan en Bs/kg o Bs/L y se guardan en Bs/g o Bs/ml (÷1000).
- Cada cambio de stock deja un movimiento en `movimientos_inventario` (kardex).

## 6. Base de datos (Supabase)

### Tablas principales
`usuarios`, `proveedores`, `insumos` (stock, mínimo, costo actual, `es_envase_default`), `productos` (precio, área, `costo_anterior_bs`, `margen_anterior_pct`), `recetas`, `precios_historicos`, `pedidos` (`estado_preparacion`, `estado_pago`, `es_historico`, `idempotency_key`), `detalle_pedidos` (precio y costo congelados), `comandas` (una por área, `items_json`, `envases_requeridos`), `pagos`, `mermas`, `movimientos_inventario`, `proyecciones_demanda`, `recomendaciones_ia`, `ordenes_compra`.

IDs legibles: `PROV-01`, `INS-01`, `PROD-01`, `PH-01`, `MER-01`, `PED-101`. Modalidad: `'MESA'` | `'PARA_LLEVAR'`.
Estados de comanda: `Pendiente` → `En preparación` → `Listo` → `Entregado`; además `Cancelacion_Solicitada`, `Cancelado`.

Realtime activo en: `pedidos`, `comandas`, `insumos`, `productos`, `mermas`, `recomendaciones_ia`, `proyecciones_demanda`.

### Vistas (solo lectura)
- `v_productos_rentabilidad`: `costo_actual_bs`, `margen_actual_pct`, `costo_anterior_bs`, `margen_anterior_pct`, `diff_costo_bs`, `diff_margen_pts`, `costo_para_llevar_bs`.
- `v_disponibilidad_menu`: `porciones_disponibles` por producto (insumo limitante).
- `v_contexto_ia_insumos`: `estado_stock`, `compra_regla_tradicional`, `costo_regla_tradicional_bs`, `consumo_jornada_actual`, `merma_acumulada`, `variacion_precio_pct` (último vs anterior: carne +16.67 %).

### Funciones RPC (llamar con `supabase.rpc(nombre, params)`)
| Función | Parámetros | Devuelve / notas |
|---|---|---|
| `crear_pedido_atomico` | `p_usuario_id, p_modalidad, p_numero_mesa, p_items [{producto_id, cantidad}], p_idempotency_key` | `{pedido_id, total_bs, envases_usados, estado_pago}` o `{pedido_id, duplicado_evitado:true}`. Error `STOCK_INSUFICIENTE: …` |
| `avanzar_estado_comanda` | `p_comanda_id, p_usuario_id` | `{comanda_id, estado_comanda, estado_pedido}` |
| `actualizar_precio_insumo` | `p_usuario_id, p_insumo_id, p_proveedor_id, p_precio_ingresado, p_es_precio_por_kg_o_l=true, p_observacion` | Solo admin. Guarda costo/margen anterior y registra en historial |
| `cobrar_pedido` | `p_usuario_id, p_pedido_id, p_metodo ('EFECTIVO'\|'QR'), p_idempotency_key` | Solo cajera/admin |
| `registrar_merma` | `p_usuario_id, p_insumo_id, p_cantidad, p_motivo` | `{merma_id, stock_nuevo, alerta_stock}` |
| `gestionar_cancelacion_comanda` | `p_usuario_id, p_comanda_id, p_motivo, p_accion ('SOLICITAR'\|'CONVERTIR_PARA_LLEVAR'\|'AUTORIZAR')` | Pendiente: cancela y devuelve stock y envases. En preparación: el mesero solicita; cajera/admin autoriza (pasa a mermas) |
| `decidir_recomendacion_ia` | `p_usuario_id, p_recomendacion_id, p_estado ('APROBADA'\|'AJUSTADA'\|'DESCARTADA'), p_decision_json` | Solo admin. `{"compras":[{"insumo_id":"INS-01","cantidad":1500}]}` crea `ordenes_compra` (no suma stock) |
| `reset_demo_oficial` | — | Restablece datos oficiales; próximo pedido PED-101 |
| `verificar_pin` | `p_usuario_id, p_pin` | `boolean` (login de perfil) |

### Reglas de uso en el frontend
- Leer usuarios con `.from('usuarios').select('id, nombre, rol')`. **`select('*')` falla** (la columna `pin` está oculta).
- Enviar **siempre** `p_idempotency_key` generado en el dispositivo y reutilizarlo en los reintentos. `crypto.randomUUID()` no existe en `http://192.168.x.x` (contexto no seguro): usar un respaldo en `lib/uuid.ts`.
- Ventas del día: filtrar `es_historico = false` (debe dar 504.00 Bs, no 716.00).
- Realtime: suscribirse con filtro por área, p. ej. `table: 'comandas', filter: 'area_destino=eq.Cocina'`. Al reconectar, volver a pedir el estado completo (no confiar en los eventos perdidos).
- En React va solo la clave `anon`. La `service_role` y las credenciales de Vertex AI van en la Edge Function y en `.env` (nunca en el repo).

## 7. Datos oficiales y trampas

5 productos, **13 insumos** (un párrafo del reto dice 12: es error). El seed ya evita las trampas; no las reintroducir:
1. **PH-04** (carne a 56 Bs/kg) NO se carga: el alza se ingresa en vivo.
2. **PED-101..103** NO se cargan: se crean en vivo. Solo PED-098..100 como históricos (`es_historico = true`, sin descontar stock).
3. Las **mermas históricas** no se restan del stock inicial (si no, la carne daría 260 g).
4. Envases: 8 en el pedido #102 (4 Silpanchos + 4 Trancapechos; las sodas no).
5. Trancapecho cuesta 10.425 Bs exactos → mostrar **10.43**.

## 8. Demo en vivo (valores que DEBEN salir; ya verificados en PostgreSQL 16)

Guion: reset → admin sube INS-01 (PROV-01) de 48.00 a **56.00 Bs/kg** → mesero registra:
- #101 Mesa 3: 6 Silpancho Clásico + 4 Jugo de Naranja → **208.00 Bs**
- #102 Para llevar: 4 Silpancho Clásico + 4 Trancapecho + 2 Soda → **216.00 Bs**, **8 envases**
- #103 Mesa 1: 2 Trancapecho + 2 Jugo + 2 Soda → **80.00 Bs**
- Total jornada **504.00 Bs**

Inventario final: Carne **440 g ALERTA** (mín 1,500) · Naranja **500 g ALERTA** (mín 2,000) · Arroz 3,440 · Papa 3,720 · Huevo 44 · Pan molido 1,550 · Marraqueta 24 · Tomate 1,820 · Cebolla 1,580 · Locoto 470 · Aceite 3,500 ml · Soda 44 · Envases 92 (todos OK).

| Producto | Costo antes → ahora (Bs) | Margen antes → ahora |
|---|---|---|
| PROD-01 Silpancho Clásico (28.00) | 11.40 → 12.52 | 59.3 % → 55.3 % (−4.0) |
| PROD-02 Silpancho Especial (35.00) | 15.40 → 17.00 | 56.0 % → 51.4 % (−4.6) |
| PROD-03 Trancapecho (22.00) | 9.55 → 10.43 | 56.6 % → 52.6 % (−4.0) |
| PROD-04 Jugo (10.00) | 3.60 | 64.0 % sin cambio |
| PROD-05 Soda (8.00) | 4.50 | 43.8 % sin cambio |

Regla tradicional esperada: Carne comprar **2,060 g (115.36 Bs)**, Naranja **3,000 g (21.60 Bs)**.

## 9. Módulo de IA (25 pts)

- Tarea: **Compras inteligentes + Impacto de precios**. Un chat genérico NO cumple el reto.
- Entrada: `v_contexto_ia_insumos` + ventas + mermas + historial de precios.
- Salida en JSON validado, guardada en `recomendaciones_ia` con `regla_tradicional_json`, `recomendacion_ia_json`, `datos_contexto_json`, `origen`.
- Siempre mostrar **lado a lado** con la regla tradicional ("si stock < mínimo, comprar hasta el stock inicial") y explicar por qué la IA es mejor (alza +16.67 %, velocidad de venta, merma de 180 g, días de cobertura).
- **Human-in-the-loop:** la IA nunca ejecuta; el admin decide con `decidir_recomendacion_ia`.
- Límites antes de mostrar (sin cantidades absurdas), nivel de confianza (el historial es corto: 3 pedidos) y respaldo local si Vertex AI falla.
- Impacto de precio: p. ej. Silpancho Clásico a 31.00 Bs recupera margen 59.6 %; mantener 28.00 deja 55.3 %.
- Evidencia: tests o tabla de casos (con y sin alza, con y sin merma) que muestren la diferencia con la regla.
- Opcional si sobra tiempo: asistente de consultas con herramientas fijas de solo lectura (sin RAG).

## 10. Conexión entre dispositivos

Mesero, Cocina, Barra y Admin en dispositivos distintos, todos contra Supabase (Realtime). Requiere internet: llevar hotspot con datos móviles y el video de respaldo. Indicador "Conectado / Sin conexión" en cada pantalla; sonido en Cocina/Barra al entrar comanda; QR en Admin con la URL de la app.

## 11. Pendientes conocidos (declarar, no bloquear)

- Las RPC confían en `p_usuario_id`: con la clave pública se podría suplantar a otro usuario. En producción: Supabase Auth.
- `reset_demo_oficial` es ejecutable con la clave pública: quitar el permiso después del último ensayo.
- Verificaciones `v_rol <> 'admin'` dejan pasar usuarios inactivos (rol NULL); arreglo: `IS DISTINCT FROM`.
- `01_schema` falla si se corre dos veces (`ALTER PUBLICATION`).
- `CURRENT_DATE` en Supabase usa UTC.

## 12. Cómo trabajar en este repo

- Cambios chicos, un commit por paso, mensajes en español con prefijo convencional.
- No cambiar las firmas de las RPC sin actualizar `client/src/lib/rpc.ts`.
- Cualquier cambio en SQL va en una migración nueva (`05_…sql`), no editando las anteriores.
- Antes de dar algo por terminado: correr la demo de la sección 8 (reset + alza + 3 pedidos) y comparar contra la tabla.
- Nunca subir `.env`, claves ni archivos de video.
