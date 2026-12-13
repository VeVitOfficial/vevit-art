import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

// Service-role klient: obejde RLS. Vytváří se až při prvním použití, ne při načtení
// modulu: `next build` načítá API routy kvůli datům stránek a bez klíčů v prostředí
// buildu by createClient spadl („supabaseUrl is required“).
export function supabaseAdmin(): SupabaseClient {
  client ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  return client;
}
