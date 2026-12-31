import { bindings, defineConfig, defineWorker } from "cf/config";
import { PUBLIC_VARS } from "./cloudflare.public-vars.mts";

// Tajné hodnoty sem nepatří: zadávají se v dashboardu jako Secret (postup v README).
// Nasazení přes `cf` smaže proměnné typu Text, které nejsou v tomto souboru. Secrets zůstávají.
export default defineConfig({
  worker: defineWorker({
    name: "vevit-art",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-30",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      // Písmo vodoznaku si stahuje služba Cloudflare Images, middleware by ji odmítl jako robota.
      runWorkerFirst: ["/*", "!/_next/static/*", "!/watermark/*"],
    },
    observability: { enabled: true },
    env: {
      ASSETS: bindings.assets(),
      // Zpracování obrázků portfolií (lib/process-artwork.cloudflare.ts), náhrada za sharp.
      IMAGES: bindings.images(),
      NEXT_PUBLIC_SUPABASE_URL: bindings.text(PUBLIC_VARS.NEXT_PUBLIC_SUPABASE_URL),
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: bindings.text(PUBLIC_VARS.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: bindings.text(PUBLIC_VARS.NEXT_PUBLIC_TURNSTILE_SITE_KEY),
      // Povolené domény formulářů. Nikdy sem nedávat localhost.
      TURNSTILE_HOSTNAMES: bindings.text("vevit.art,www.vevit.art"),
      CONTACT_ALLOWED_ORIGIN: bindings.text("https://vevit.art"),
    },
  }),
});
