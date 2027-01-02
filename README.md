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

## VeVit Ateliér

Aplikace pro umělce na `/atelier`: kreslení, portfolio, Zákulisí a Discord. Jde nainstalovat na plochu telefonu i tabletu
(v prohlížeči „Přidat na plochu“). Přístup má stejný jako Zákulisí: přihlášený VeVit účet, který podal přihlášku.

- V kódu a databázi zůstal pracovní název `studio`, uživatel ho nikde nevidí.
- Kód: `app/(studio)`, `components/studio`, `lib/studio`, `app/api/studio`, vzhled `styles/studio.css`.
- Databáze: migrace `0013_studio` a `0014_komunita_kanaly` v `supabase/migrations` (nové tabulky a soukromý bucket `studio-drawings`, nic stávajícího nemění).
  Bez ní jde kreslit a ukládat do zařízení, ale ne do účtu.
- Soubory migrací začínají časem ve tvaru `RRRRMMDDHHMMSS_`, který musí sedět s historií v databázi, a nová musí být nejnovější.
  Sloučení do `main` je přes propojení se Supabase samo spustí na ostré databázi (kontrola „Supabase Preview“).
- Kresby se ukládají nejdřív do zařízení (IndexedDB) a pak do účtu. Plátno a seznam kreseb fungují i bez internetu.

### Aplikace pro Android (APK)

Složka `android` je samostatná nativní aplikace: obrazovky v Kotlinu (Jetpack Compose, `android/app`), kreslení v Rustu (`android/jadro`).
Plátno a kresby fungují i bez internetu a bez účtu. Portfolio, Komunita a Zákulisí potřebují přihlášení a data berou ze stejného API jako web
(`app/api/studio`), naposledy načtené Zákulisí jde číst i bez internetu. Přehled a Barvy jako samostatné stránky jsou jen na webu.
Formát kresby je stejný jako na webu, takže tutéž kresbu jde otevřít v obou. Změna plátna na webu (`lib/studio/draw`) se do aplikace
nepřenese sama: uprav i jádro a vydej nové APK se zvýšeným `versionCode`.

- Sestavení: JDK 17+, Android SDK 36, NDK 27 nebo novější, Gradle 9.5 a Rust s cíli
  `rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android`. Ve složce `android` pak `gradle assembleRelease`.
- Testy: `cargo test` v `android/jadro` a `gradle testDebugUnitTest` v `android`. Shodu s webem hlídá `tests/shoda_s_webem.rs`;
  po změně plátna na webu nejdřív obnov vzor příkazem `node android/jadro/tests/shoda.mjs`.
- Vývoj proti místnímu webu: `gradle installDebug -Pweb=http://localhost:3000` a `adb reverse tcp:3000 tcp:3000`. Vývojová verze se instaluje vedle vydané.
- Přihlášení: aplikace otevře prohlížeč na `/api/auth/app`, dostane jednorázový kód a vymění ho za token (`lib/app-login.ts`). Heslo nikdy nevidí.
- Podpis: `ATELIER_KEYSTORE` (cesta ke klíči) a `ATELIER_KEYSTORE_PASSWORD`. Klíč do repa nepatří. Bez něj nejde nainstalovanou aplikaci aktualizovat.
- Stažení z webu: podepsané APK patří do `public/vevit-atelier.apk`, odkaz na něj je v `components/studio/AndroidApp.tsx`.
- `public/.well-known/assetlinks.json` obsahuje otisk klíče. Bez shody se odkazy na části Ateliéru otevřou v prohlížeči místo v aplikaci. Při vydání na Google Play přidej i otisk z Play App Signing.

### Discord

Zprávy čte bot přes API, píše se přes webhook pod jménem umělce. Nic neběží trvale, není potřeba žádný další server.

1. Na <https://discord.com/developers/applications> vytvoř aplikaci, v části **Bot** zkopíruj token a zapni **Message Content Intent**.
2. V části **OAuth2 → URL Generator** zvol `bot` a oprávnění View Channels, Read Message History, Add Reactions a Manage Webhooks. Vzniklým odkazem pozvi bota na server.
3. Na hostingu nastav `DISCORD_BOT_TOKEN` a `DISCORD_GUILD_ID`, na Cloudflare obojí jako **Secret** (proměnnou typu Text by další nasazení smazalo). ID serveru získáš v Discordu se zapnutým vývojářským režimem pravým tlačítkem na server.
4. V aplikaci otevři Komunitu. Kanály, které na Discordu vidí každý, se ukážou samy i s kategoriemi, vlákny a fóry, a psát jde tam, kam smí @everyone.
   Soukromé a 18+ kanály vidí jen správa (zámek), umělcům je ukáže ikona nastavení vedle názvu serveru. Bot k nim musí mít na Discordu přístup.
