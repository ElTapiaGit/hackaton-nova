import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Solo la clave pública `anon` va en el frontend. La service_role y las
// credenciales de Vertex AI viven en la Edge Function.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigurado = Boolean(url && anonKey)

export const supabase: SupabaseClient | null = supabaseConfigurado
  ? createClient(url!, anonKey!, {
      auth: { persistSession: false },
      realtime: { params: { eventsPerSecond: 20 } },
    })
  : null

export function cliente(): SupabaseClient {
  if (!supabase) throw new Error('Supabase no está configurado: copia .env.example a .env')
  return supabase
}
