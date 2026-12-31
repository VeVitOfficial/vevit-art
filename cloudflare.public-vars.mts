/**
 * Veřejné hodnoty pro Cloudflare, v prohlížeči je vidí každý. Tajné klíče (sb_secret_, service role) sem nikdy nepatří.
 * `vite build` je vloží do kódu, `cloudflare.config.ts` je předá běžícímu Workeru. Proměnná prostředí při buildu má přednost.
 */
export const PUBLIC_VARS = {
  NEXT_PUBLIC_SUPABASE_URL: "https://qbfwujnwpmyjjchzwwug.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_rLGJWaFW9hBje5Ag1FJrIg_MKdi3Tae",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAHKM6uoFJuYz2nUR",
};
