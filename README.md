# Hackathon NOVA - Silpancheria El Valle

MVP que conecta **pedido → Cocina/Barra → descuento de inventario por receta → costo y margen en tiempo real → recomendación de IA revisable por el administrador**.

## Instalación y ejecución (3 comandos)

```bash
cp .env.example .env      # completar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
npm install               # instala también client/
npm run dev               # Vite con --host: las tablets entran por la IP de la red
```

Otros comandos: `npm test` (Vitest) · `npm run build`.

Requisito previo: correr en Supabase las migraciones `supabase/migrations/01` a `04` en orden.

## Perfiles (PIN del seed)

| Perfil | PIN | Pantalla |
|---|---|---|
| Carlos · Mesero | 1111 | Toma pedidos Mesa / Para llevar, entrega, solicita cancelaciones |
| Lucía · Cajera | 2222 | Todo lo del mesero + cobro (Efectivo/QR) + autoriza cancelaciones |
| Mateo · Cocina | 3333 | Kanban de platos |
| Sofía · Barra | 4444 | Kanban de bebidas |
| Jhon · Admin | 0000 | Ventas, inventario, márgenes, precios, mermas, IA, reset y QR |

## Estructura del frontend (`client/src`)

- `lib/` — única capa que habla con Supabase: `rpc.ts` (funciones tipadas), `realtime.ts` (suscripción + recarga completa al reconectar), `uuid.ts` (claves de idempotencia en contextos no seguros), `formato.ts` (solo presentación), `carrito.ts`, `ia.ts` (contrato y límites de la IA).
- `vistas/` — `SelectorPerfil`, `Mesero` (mesero y cajera), `VistaArea` (Cocina y Barra), `Admin`.
- `componentes/` — `TarjetaComanda`, `TablaInventario`, `PanelIA`, `QRConexion`, UI base.

Regla del proyecto: el dinero, el stock y los márgenes se calculan en PostgreSQL; el frontend solo llama RPC y lee vistas.
