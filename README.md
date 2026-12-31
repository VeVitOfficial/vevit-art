# vevit-art

Web vevit.art: Next.js, Supabase, Resend. Proměnné prostředí popisuje `.env.example`.

## Cloudflare Workers

Aplikace se pro Cloudflare sestavuje přes [vinext](https://vinext.dev).
Konfigurace: `cloudflare.config.ts`, `vite.config.mts`, `worker/index.ts`, `public/_headers`.

```bash
npm run build:cloudflare
npm run start:cloudflare    # hotový Worker lokálně
npm run deploy:cloudflare   # nasadí poslední build, vyžaduje `npx cf auth login`
```

Workers Builds: Build command `npm run build:cloudflare`, Deploy command `npm run deploy:cloudflare`.

- **Veřejné hodnoty** jsou v `cloudflare.public-vars.mts` a `cloudflare.config.ts`, v dashboardu se nezadávají.
- **Settings → Variables and Secrets**, vše jako **Secret**: `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`,
  `ART_SSO_SECRET` (stejný jako na vevit.cz), `ART_SESSION_SECRET`, `ART_TOKEN_SECRET`, `TURNSTILE_SECRET`.
- **Turnstile:** formuláře projdou jen na doménách z `TURNSTILE_HOSTNAMES`, na `workers.dev` ne.
- **Obrázky:** místo `sharp` je zpracuje Cloudflare Images (`lib/process-artwork.cloudflare.ts`), zdarma 5 000 různých
  úprav měsíčně. Vodoznak jde ověřit jen na skutečném Cloudflare, místní simulátor ho neumí.
