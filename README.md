# Silpanchería El Valle — Hackathon NOVA (Cochabamba)

MVP funcional que conecta todo el flujo de una silpanchería en tiempo real:

**pedido → Cocina / Barra → descuento de inventario por receta → costo y margen al instante → caja**

## El problema

En una silpanchería que trabaja con pedidos en papel y costos en cuadernos hay **ceguera operativa y financiera**:

| Dolor | Cómo lo resuelve el sistema |
|---|---|
| **No saben cuánto ganan** cuando sube un insumo | El admin ingresa el nuevo precio (ej. carne 48 → 56 Bs/kg) y ve al instante el costo y margen de cada plato, antes y después, con la caída en puntos. |
| **Se quedan sin stock en hora pico** | Cada pedido descuenta los gramos exactos por receta. El mesero ve cuántas porciones quedan de cada plato y hay alerta cuando un insumo baja del mínimo. |
| **Platos y bebidas se mezclan** | Los platos van solo a Cocina y las bebidas solo a Barra, en tableros separados en tiempo real. El mesero recibe un aviso cuando algo está listo. |
| **Mermas invisibles** | Las pérdidas (huevos rotos, recortes, cancelaciones tardías) se registran con motivo y costo, y quedan en el kardex. |

## Instalación y ejecución (3 comandos)

Requisitos: **Node.js 20.19 o 22.12+** y un proyecto de **Supabase** con la base de datos cargada (ver abajo).

```bash
cp .env.example .env    # en Windows: copy .env.example .env  → completar las 2 variables
npm install             # instala también client/
npm run dev             # http://localhost:5173 y la IP de la red para las tablets
```

Variables de `.env` (en la raíz del repositorio):

| Variable | Dónde se obtiene |
|---|---|
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → clave pública (`anon` / publishable) |

Solo se usa la clave **pública**. Nunca subir `.env` ni la clave `service_role`.

Otros comandos: `npm test` (49 tests con Vitest) · `npm run build`.

### Base de datos

**Proyecto nuevo:** abrir Supabase → **SQL Editor**, pegar completo [`supabase/base_de_datos_completa.sql`](supabase/base_de_datos_completa.sql) y pulsar **Run**. Crea tablas, vistas, funciones, permisos y carga los datos oficiales.

**Proyecto existente:** correr en orden solo las migraciones que falten de [`supabase/migrations/`](supabase/migrations/):

| Archivo | Qué hace |
|---|---|
| `01_schema_tablas_y_rls.sql` | 15 tablas, RLS y Realtime (falla si se corre dos veces) |
| `02_vistas.sql` | Rentabilidad, disponibilidad del menú y contexto de inventario |
| `03_funciones_y_seed.sql` | Funciones RPC y datos oficiales (`reset_demo_oficial`) |
| `05_permisos_anon_y_verificar_pin.sql` | Lectura para la app (sin la columna `pin`) y login por PIN |
| `06_variacion_precio_ultimo_vs_anterior.sql` | Variación de precio último vs anterior (carne +16.67 %) |
| `07_restaurar_avanzar_estado_comanda.sql` | Avance de comandas en Cocina/Barra |
| `08_cancelacion_comanda_lista.sql` | Cancelación de pedidos ya preparados: para llevar o a mermas |

### Usar en varios dispositivos

`npm run dev` ya expone la app en la red local. Mesero, Cocina, Barra y Admin entran desde sus tablets o celulares con la dirección **Network** que muestra la consola (todos en la misma red, por ejemplo un hotspot). En el Admin, pestaña **Demo**, hay un **código QR** con esa dirección.

Para compartirla fuera de la red local se puede usar un túnel de Cloudflare (ya permitido en `vite.config.ts`):

```bash
cloudflared tunnel --url http://localhost:5173
```

## Perfiles

Cada dispositivo elige su perfil y entra con PIN (usuarios del seed):

| Perfil | PIN | Qué hace |
|---|---|---|
| Carlos · Mesero | 1111 | Toma pedidos en mesa o para llevar, entrega lo que está listo, solicita cancelaciones. No cobra. |
| Lucía · Cajera | 2222 | Todo lo del mesero + cobro en efectivo (con cálculo de cambio) o QR + decide las cancelaciones tardías. |
| Mateo · Cocina | 3333 | Tablero de platos: Pendiente → En preparación → Listo. |
| Sofía · Barra | 4444 | Tablero de bebidas con el mismo flujo. |
| Jhon · Admin | 0000 | Ventas, inventario y alertas, costos y márgenes, cambio de precios, mermas, QR y reset de la demo. |

## Funcionalidades

**Mesero y Caja**
- Menú con precio y **porciones disponibles según el stock**; un plato sin insumos no se puede pedir.
- Pedido en **Mesa (1–8)** o **Para llevar**, con total y conteo de envases antes de confirmar (1 envase por plato, nunca por bebida).
- Cada pedido se envía con una **clave de idempotencia**: un doble clic o un reintento por mala señal no lo duplica.
- **Aviso al mesero** (mensaje, sonido y vibración) cuando Cocina o Barra marcan un pedido como listo.
- **Cobro en efectivo con ayuda de cambio**: la cajera ingresa lo que entregó el cliente y ve el cambio y cómo darlo en billetes y monedas.
- **Cancelaciones** según el estado: si está pendiente se cancela y se devuelve el stock; si ya se cocinó, la caja decide entre **pasar para llevar** (usa envases) o **descartar a mermas**.

**Cocina y Barra**
- Tableros separados con 3 columnas, en tiempo real, ordenados del más antiguo al más nuevo y con minutos transcurridos.
- Pedidos para llevar resaltados con la cantidad de envases.
- Sonido al entrar una comanda nueva.

**Administrador**
- **Resumen**: ventas de la jornada, cobrado, por cobrar, envases y alertas; aviso de los platos que perdieron margen.
- **Inventario**: los 13 insumos con stock, mínimo, estado OK / ALERTA, variación de precio, consumo y mermas; registro de mermas.
- **Costos y precios**: costo y margen antes → ahora por plato y costo para llevar aparte; actualización de precio en Bs/kg, Bs/L o Bs/unid.
- **Demo**: QR de conexión, guion y **reset** a los datos oficiales.

Todas las pantallas muestran **Conectado / Sin conexión** y, al reconectarse, vuelven a cargar el estado completo.

## Reglas deterministas (sin IA en el dinero)

Toda la lógica de dinero e inventario vive en **PostgreSQL**. El frontend solo llama funciones RPC y lee vistas; no recalcula costos, márgenes ni stock.

- **Costo** = Σ cantidad de receta × costo unitario vigente · **Margen** = (precio − costo) / precio × 100.
- El descuento por receta es **todo o nada** (transacción con `SELECT … FOR UPDATE`): si falta un insumo, el pedido se rechaza con un mensaje claro y no se descuenta nada.
- Precios guardados en Bs/g o Bs/ml (el admin ingresa Bs/kg o Bs/L y se divide entre 1000).
- Redondeo mitad hacia arriba: Bs a 2 decimales (10.425 → **10.43**), márgenes a 1 decimal.
- Alerta cuando `stock_actual < stock_minimo`.
- El margen oficial **no incluye** el envase; el costo para llevar se muestra aparte.
- Cada pedido congela precio y costo de sus líneas, para que un alza posterior no altere ventas pasadas.
- Cada cambio de stock queda en `movimientos_inventario` (kardex).

## Guion de la demo y resultados esperados

1. **Admin → Demo → Reset de la demo** (el próximo pedido será PED-101).
2. **Admin → Costos y precios**: carne `INS-01` (PROV-01) de 48.00 a **56.00 Bs/kg**.
3. **Mesero** registra:

| Pedido | Contenido | Total |
|---|---|---|
| #101 Mesa 3 | 6 Silpancho Clásico + 4 Jugo de Naranja | **208.00 Bs** |
| #102 Para llevar | 4 Silpancho Clásico + 4 Trancapecho + 2 Soda | **216.00 Bs**, 8 envases |
| #103 Mesa 1 | 2 Trancapecho + 2 Jugo + 2 Soda | **80.00 Bs** |
| | **Total de la jornada** | **504.00 Bs** |

**Inventario final:** Carne **440 g ALERTA** (mín. 1,500) · Naranja **500 g ALERTA** (mín. 2,000) · los otros 11 insumos OK (Soda 44, Envases 92).

| Producto | Costo antes → ahora | Margen antes → ahora |
|---|---|---|
| Silpancho Clásico (28.00 Bs) | 11.40 → 12.52 Bs | 59.3 % → 55.3 % (−4.0) |
| Silpancho Especial (35.00 Bs) | 15.40 → 17.00 Bs | 56.0 % → 51.4 % (−4.6) |
| Trancapecho (22.00 Bs) | 9.55 → 10.43 Bs | 56.6 % → 52.6 % (−4.0) |
| Jugo de Naranja (10.00 Bs) | 3.60 Bs | 64.0 % sin cambio |
| Soda (8.00 Bs) | 4.50 Bs | 43.8 % sin cambio |

Estos valores se verificaron contra la base de datos de Supabase ejecutando el guion desde la interfaz.

## Stack

- **Frontend:** React 19 + Vite + Tailwind CSS 4 + TypeScript · tests con Vitest.
- **Backend:** Supabase (PostgreSQL, Realtime y funciones RPC en SQL).

## Estructura

```
├─ client/                  App web (React + Vite)
│  └─ src/
│     ├─ vistas/            SelectorPerfil, Mesero (mesero y caja), VistaArea (Cocina y Barra), Admin
│     ├─ componentes/       TarjetaComanda, TablaInventario, PanelCambio, DecisionCancelacion, QRConexion…
│     └─ lib/               Única capa que habla con Supabase: rpc, realtime, uuid, formato, carrito, cambio…
├─ supabase/
│  ├─ migrations/           Migraciones 01–08
│  └─ base_de_datos_completa.sql
├─ CLAUDE.md                Contexto técnico del proyecto
└─ .env.example
```

## Tests

`npm test` ejecuta 49 tests: totales y envases de los pedidos #101–#103, formato de montos y márgenes, claves de idempotencia en redes sin HTTPS, reintentos ante fallas de red, cálculo de cambio en efectivo, detección de pedidos listos y la lógica de comparación de compras.

## Estado y limitaciones conocidas

- **Módulo de IA:** no está incluido en esta entrega (la pestaña está oculta). Quedan en el repositorio el panel de comparación contra la regla tradicional, el contrato de datos y sus tests, como base para implementarlo con una Edge Function.
- **Seguridad (MVP):** las funciones confían en el `usuario_id` que envía el dispositivo; en producción se reemplazaría por Supabase Auth. `reset_demo_oficial` se puede ejecutar con la clave pública: hay que quitar ese permiso después del último ensayo.
- Requiere internet (Supabase): llevar un hotspot con datos móviles para la demo.
- `CURRENT_DATE` en Supabase usa la hora UTC.
