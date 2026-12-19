# Portfolia z databáze: plán implementace

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Obsah portfolií Art3mis a Anelly přesunout do databáze vevit-art. Vykreslovat je jako Next.js stránky ve stávajícím designu a umělcům ho dát upravovat (texty, seznamy, obrázky) ve VeVit účtu na vevit.cz.

**Architecture:** vevit-art dostane tabulku `portfolios` (jsonb `content`). Server-side komponentu na design pod vlastní route group bez layoutu webu. HMAC endpoint na zpracování nahraného obrázku. vevit-web-app čte a zapisuje `portfolios` přímo service klíčem (jako dnes `artist_profiles`), nahrává soubory podepsanou URL do `applications/portfolio-tmp/` a zpracování vyžádá u vevit-art. Validace obsahu je jeden soubor bez importů, zkopírovaný beze změny do obou repozitářů.

**Tech Stack:** vevit-art: Next.js 15.5, React 19, Supabase, sharp 0.34, `node --test` (Node 26 čte `.ts`). vevit-web-app: Next.js 16 (před psaním kódu číst `node_modules/next/dist/docs/`), `node --test tests/unit/**/*.test.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-19-portfolia-z-databaze-design.md`

## Global Constraints

- Každá změna databáze (migrace, seed) se spouští až po výslovném souhlasu uživatele v chatu. Platí to pro Supabase `qbfwujnwpmyjjchzwwug`.
- Vzhled musí odpovídat dnešním souborům `content/portfolios/{art3mis,anelly}/*.dc.html` (necommitnutý stav k 2026-12-19). Před smazáním těch souborů se pořídí referenční screenshoty.
- Písma přes `next/font/google` se `subsets: ["latin", "latin-ext"]`: Art3mis Nunito (400–900), Anelly EB Garamond (400, 500, 600, italic) + Jost (400, 500). Nikdy Cormorant Garamond ani Fredoka.
- Text od uživatele se vykresluje jen jako text (žádné `dangerouslySetInnerHTML`). Přehrávač Spotify se skládá jen z ID skladby.
- Obrázky jen přes `artUrl()` → `/art-img`. Nikdy `next/image` ani `public/`.
- Stránky portfolií jsou `dynamic = "force-dynamic"` a cache `no-store`.
- Server-to-server volání posílá `User-Agent: VeVit-Account/1.0`, jinak ho middleware vevit-art odmítne.
- HMAC: hlavička `X-Art-Signature` = base64url(HMAC-SHA256(`ART_SSO_SECRET`, `"portfolio-process.v1." + body`)). Tělo `{"nick","tmpPath","exp"}`, `exp` nejvýš 120 s dopředu.
- Commity jen se soubory úkolu. Ve vevit-web-app jsou cizí necommitnuté změny (`events-page.tsx`, `events.css`), ty se nesmí přidat.
- Větve: vevit-art `feat/portfolia-z-databaze` (z `feat/zakulisi` i s necommitnutými designy), vevit-web-app `feat/art-portfolio` (z `feat/art-zakulisi`). Bez push a bez nasazení.

## Review Focus

1. **Umělec smaže všechno nebo nevyplní nepovinné části.** Stránka se vykreslí bez prázdných sekcí, bez prázdných tlačítek a nespadne. Test: Task 4, vykreslení s `{ v:1, name:"X", gallery:[], links:[], experiences:[] }`.
2. **Čtvrtá a další položka.** Zkušenosti Art3mis a rámečky galerie mají cyklické styly. Pátá zkušenost vypadá jako druhá. Test: Task 4, CSS selektory `3n+1/2/3` a `4n+…`, ověřené screenshotem s 5 zkušenostmi.
3. **Podvržená cesta obrázku nebo URL.** Cesta mimo `<nick>/` nebo s `..`, odkaz `javascript:`, Spotify URL jiné domény, odkaz na Instagram vedoucí jinam. Strict parse to odmítne, lenient vynechá. Test: Task 1.
4. **Cizí portfolio.** Umělec bez `status='accepted'`, nebo s `public_nick` jiného umělce, nesmí číst ani zapsat. Test: Task 8 (`ownedNick`).
5. **Rozbité nahrání.** Soubor nad 10 MB, špatný typ, prošlý nebo podvržený podpis, `tmpPath` jiného umělce. Odmítnutí s českou hláškou. Testy: Task 6 a Task 8.

---

## Struktura souborů

**vevit-art**
- `lib/portfolio/content.ts`: typy, limity, `parsePortfolioContent`, `spotifyTrackId`, `paragraphs`, `DESIGN_FIELDS`, `PLATFORMS`. Bez importů. Kopie je ve web-app.
- `lib/portfolio/store.ts`: `getPortfolio(nick)` (server-only).
- `lib/portfolio/process-request.ts`: `verifyProcessRequest(raw, signature, secret, now)`. Čistá funkce, testovaná.
- `supabase/migrations/0009_portfolios.sql`, `supabase/migrations/0010_seed_portfolios.sql`.
- `app/(web)/layout.tsx` a všechny dnešní stránky přesunuté pod `app/(web)/`. `app/layout.tsx` zúžený.
- `components/WebChrome.tsx`: navigace, banner, `<main>`, patička, popup a ArtGuard (sdílí `(web)` layout i `not-found`).
- `app/(portfolio)/portfolios/[nick]/{layout,page}.tsx`.
- `components/portfolio/{Art3misDesign,AnellyDesign}.tsx` + `art3mis.module.css`, `anelly.module.css`.
- `components/portfolio/{PortfolioMenu,PortfolioContactForm,PortfolioGuard}.tsx` (client), `PlatformIcon.tsx`.
- `app/api/portfolio/process/route.ts`.
- Mazání: `app/portfolios/[nick]/[file]/route.ts`, `content/portfolios/`, `public/portfolios/*/support.js`, `outputFileTracingIncludes` v `next.config.ts`.

**vevit-web-app**
- `src/lib/art/portfolio-content.ts`: kopie `lib/portfolio/content.ts`.
- `src/lib/art/portfolio.ts`: store (server-only) + čisté pomocné funkce v `src/lib/art/portfolio-images.ts`.
- `src/app/account/api/art/portfolio/{route.ts,upload/route.ts,process/route.ts,image/route.ts}`.
- `src/components/account/sections/art-portfolio.tsx`.
- Úprava: `src/app/account/(dashboard)/art/page.tsx`, `src/components/account/sections/art.tsx`.

---

### Task 0: Větve a referenční screenshoty

**Files:** žádné v repu. Screenshoty do scratchpadu.

- [ ] **Step 1:** vevit-art: `git switch -c feat/portfolia-z-databaze`. Commitnout necommitnuté designy (`content/portfolios/*`, `lib/process-artwork.ts`, `scripts/publish-art.mjs`, `docs/superpowers/specs/2026-12-19-*`, tento plán) zprávou `feat(portfolia): nové designy Art3mis a Anelly, nahrávání bez vodoznaku, návrh a plán`.
- [ ] **Step 2:** vevit-web-app: `git switch -c feat/art-portfolio` (cizí necommitnuté soubory nechat být).
- [ ] **Step 3:** Pořídit screenshoty dnešních portfolií (desktop 1440 × 900 a mobil 390 × 844, full page, UA běžného Chrome) do `scratchpad/baseline/`. Slouží k porovnání v Task 4.

### Task 1: Schéma obsahu (vevit-art)

**Files:**
- Create: `lib/portfolio/content.ts`
- Test: `lib/portfolio/content.test.mjs`

**Interfaces:**
- Produces:
  ```ts
  export type DesignKey = "art3mis" | "anelly";
  export type Platform = "spotify" | "applemusic" | "youtube" | "instagram" | "tiktok" | "pinterest";
  export type PortfolioImage = { path: string; alt: string; width: number; height: number };
  export type PortfolioLink = { platform: Platform; url: string };
  export type PortfolioExperience = { title: string; text: string };
  export type PortfolioRelease = { title: string; label: string; spotifyUrl: string; previous?: { title: string; url: string } };
  export type PortfolioContent = {
    v: 1; name: string; tagline?: string; intro?: string; heroImage?: PortfolioImage;
    aboutHeading?: string; aboutText?: string; aboutHighlight?: string; inspirations?: string; aboutImage?: PortfolioImage;
    gallery: PortfolioImage[]; release?: PortfolioRelease; links: PortfolioLink[]; bandImage?: PortfolioImage;
    experiencesHeading?: string; experiences: PortfolioExperience[];
    contactHeading?: string; contactText?: string; contactInstagram?: string;
  };
  export type FieldKey = Exclude<keyof PortfolioContent, "v">;
  export const PLATFORMS: Record<Platform, { label: string; hosts: string[] }>;
  export const DESIGN_FIELDS: Record<DesignKey, readonly FieldKey[]>;
  export const LIMITS: { name: 60; tagline: 80; intro: 400; heading: 120; aboutText: 3000; aboutHighlight: 200; inspirations: 300;
    expTitle: 80; expText: 600; experiences: 20; gallery: 60; links: 10; contactText: 1000; releaseTitle: 80; releaseLabel: 40; alt: 200; url: 500 };
  export type ParseResult = { ok: true; content: PortfolioContent } | { ok: false; error: { field: string; message: string } };
  export function parsePortfolioContent(raw: unknown, nick: string, mode: "strict" | "lenient"): ParseResult;
  export function spotifyTrackId(url: string): string | null;
  export function paragraphs(text: string | undefined): string[];
  export function isDesignKey(v: unknown): v is DesignKey;
  ```
- `DESIGN_FIELDS.art3mis` = `name, tagline, intro, heroImage, aboutHeading, aboutText, gallery, links, experiencesHeading, experiences, contactHeading, contactText`.
- `DESIGN_FIELDS.anelly` = `name, tagline, intro, heroImage, aboutHeading, aboutText, aboutHighlight, inspirations, aboutImage, release, links, bandImage, experiencesHeading, experiences, contactHeading, contactText, contactInstagram`.
- Hosty platforem: spotify `open.spotify.com`; applemusic `music.apple.com`; youtube `youtube.com, www.youtube.com, m.youtube.com, youtu.be`; instagram `instagram.com, www.instagram.com`; tiktok `tiktok.com, www.tiktok.com`; pinterest `pinterest.com` a jakákoli subdoména `*.pinterest.com`.

- [ ] **Step 1: Napsat padající testy** (`node:test`, import `./content.ts`):
  - `strict přijme seed Anelly` → `ok: true`, `content.experiences.length === 3`.
  - `strict odmítne prázdné jméno` → `{ ok:false, error:{ field:"name" } }`.
  - `strict odmítne obrázek cizího umělce` (`path:"art3mis/x.webp"` pro nick `anelly`) → `error.field === "heroImage"`. Totéž pro `"anelly/../x.webp"` a `"anelly/x.png"`.
  - `strict odmítne odkaz jiné domény` (`{platform:"instagram", url:"https://evil.com/x"}`) → `error.field === "links.0.url"`. Stejně `javascript:alert(1)` a `http://instagram.com/x` (bez https).
  - `strict odmítne příliš dlouhý text` (`experiences[0].text` 601 znaků, počítáno přes `Array.from`) → `field "experiences.0.text"`.
  - `strict odmítne 21 zkušeností` → `field "experiences"`.
  - `lenient vynechá neplatné položky`: dva odkazy, jeden neplatný → `links.length === 1`, `ok:true`. Neplatný `heroImage` → `undefined`.
  - `lenient bez jména dá ""`.
  - `spotifyTrackId`: `https://open.spotify.com/track/0pExs8qAnAcmwP2Vl29ps4?si=abc` → `"0pExs8qAnAcmwP2Vl29ps4"`. `https://open.spotify.com/intl-cs/track/0pExs8qAnAcmwP2Vl29ps4` → totéž. `https://evil.com/track/0pExs8qAnAcmwP2Vl29ps4` → `null`. `https://open.spotify.com/album/…` → `null`.
  - `release s neplatnou spotifyUrl` strict → `field "release.spotifyUrl"`.
  - `paragraphs("a\n\n\nb\r\n\r\nc")` → `["a","b","c"]`. `paragraphs(undefined)` → `[]`.
  - Texty se trimují, `\r\n` → `\n` a odstraní se řídicí znaky kromě `\n`. `"a\u0000b"` → `"ab"`.
- [ ] **Step 2:** `npm test` → FAIL (modul neexistuje).
- [ ] **Step 3:** Implementovat `lib/portfolio/content.ts` podle rozhraní. Bez importů. Hlavička v komentáři: „Kopie v vevit-web-app/src/lib/art/portfolio-content.ts, měnit obě naráz.“ Cesta obrázku `^${nick}/[a-z0-9_-]+\.webp$`. `alt` povinný (1–200). `width` a `height` celá čísla 1–20000. `aboutText` max 3000 a každý odstavec max 1500. Nepovinný řetězec, který je po trimu prázdný, je `undefined`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(portfolia): schéma a validace obsahu portfolia`.

### Task 2: Tabulka a seed (vevit-art)

**Files:**
- Create: `supabase/migrations/0009_portfolios.sql`, `supabase/migrations/0010_seed_portfolios.sql`, `scripts/build-portfolio-seed.mjs`

- [ ] **Step 1:** `0009_portfolios.sql`: tabulka `public.portfolios (nick text primary key check (nick ~ '^[a-z0-9_-]{1,40}$'), design text not null check (design in ('art3mis','anelly')), protected boolean not null default true, content jsonb not null, updated_at timestamptz not null default now())`. Zapnout RLS, `revoke all … from anon, authenticated`, stejně jako `0005`.
- [ ] **Step 2:** `scripts/build-portfolio-seed.mjs` sestaví obsah obou portfolií přesně z dnešních `.dc.html`. Rozměry obrázků zjistí stažením z bucketu `art` (service key z `.env.local`, jen čtení) a přes `sharp().metadata()`. Content projde `parsePortfolioContent(…, "strict")` a skript vypíše `0010_seed_portfolios.sql` (`insert … on conflict (nick) do update`). Hodnoty:
  - **Art3mis:** design `art3mis`, protected `true`.
    - `name` „Art3mis“, `tagline` „Ilustrátorka“, `intro` věta z úvodu, `heroImage` `art3mis/20251020_222528-605336dc.webp` (alt „Ukázka ilustrace od Art3mis“).
    - `aboutHeading` „Kreslím od dětství a pořád se učím nové věci.“, `aboutText` oba odstavce oddělené `\n\n`.
    - `gallery`: 11 děl ze seznamu `artworks` (cesta přes `artPathFor`, alt ze seznamu).
    - `links`: instagram `https://www.instagram.com/rakansmiella`, pinterest `https://pinterest.com/art3mis_dragon`.
    - `experiencesHeading` „Zkušenosti & plány“, `experiences`: Výstavy, Spolupráce, Učení s dnešními texty.
    - `contactHeading` „Ozvi se mi.“, `contactText` dnešní věta.
  - **Anelly:** design `anelly`, protected `false`.
    - `name` „Anelly“, `tagline` „pop, indie pop, christian pop“, `intro` „Zpěvačka a autorka písní z Prahy. Píšu hlavně o víře a o věcech, o kterých se moc nemluví.“.
    - Obrázky: `heroImage` `anelly/img_5636.webp` (alt „Anelly na louce“), `aboutImage` `anelly/img_5631.webp` („Portrét Anelly“), `bandImage` `anelly/img_5609.webp` („Anelly v pohybu“).
    - O mně: `aboutHeading`, `aboutText` (odstavec o víře), `aboutHighlight` „Píšu songy, hraju a zpívám.“, `inspirations` „Gracie Abrams, Zoe Levert a Grace Runkle“ (stránka přidá „Největší inspirace: “ a tečku).
    - `release`: title „Mercy“, label „nový singl“, spotifyUrl `https://open.spotify.com/track/0pExs8qAnAcmwP2Vl29ps4`, previous `{ title:"Fading (videoklip na YouTube)", url:"https://youtu.be/nn9ocu0MKTk" }`.
    - `links`: spotify, applemusic (`https://music.apple.com/cz/artist/anelly/6768825855`), youtube, instagram, tiktok s dnešními URL.
    - `experiencesHeading` „Zkušenosti“ + 3 řádky.
    - Kontakt: `contactHeading` „Chystám další singl.“, `contactText`, `contactInstagram` `https://www.instagram.com/_anelly_music`.
- [ ] **Step 3:** Spustit `node --env-file=.env.local scripts/build-portfolio-seed.mjs` → vznikne `0010_seed_portfolios.sql`. Zkontrolovat, že obsahuje 2 řádky.
- [ ] **Step 4: ZASTAVIT a zeptat se uživatele** na aplikaci `0009` a `0010` do `qbfwujnwpmyjjchzwwug`. Po souhlasu aplikovat (`apply_migration`) a ověřit `select nick, design, protected, jsonb_array_length(content->'experiences') from portfolios` → 2 řádky, 3/3.
- [ ] **Step 5:** Commit `feat(portfolia): tabulka portfolios a seed z dnešních stránek`.

### Task 3: Layout webu oddělený od portfolií (vevit-art)

**Files:**
- Create: `app/(web)/layout.tsx`, `components/WebChrome.tsx`
- Move: všechny složky stránek z `app/` kromě `api`, `art-img` a `portfolios` do `app/(web)/` (`git mv`): `page.tsx`, `ai-policy`, `artist`, `list`, `prihlaseni`, `stat-se-umelcem`, `zakulisi`, `zpracovani-osobnich-udaju`. Do skupiny jde i `sitemap.ts`, pokud ji Next 15.5 v route group podporuje. Jinak zůstane v kořeni.
- Modify: `app/layout.tsx` (zůstane `<html>`, `<head>` se skriptem tématu, `<body>`, fonty webu, Analytics, SpeedInsights, metadata), `app/not-found.tsx` (obalit do `WebChrome`).

**Interfaces:**
- Produces: `export default function WebChrome({ children }: { children: React.ReactNode })` vykreslí skip-link, `ArtistPopupProvider`, `Navbar`, `FreeMediaBanner`, `<main id="main">`, `Footer`, `ArtGuard` a `JsonLd` (rootJsonLd). Importuje `./globals.css` a `@/styles/art-guard.css`, aby se styly webu nenačítaly do portfolií.

- [ ] **Step 1:** Přesunout soubory, vytvořit `WebChrome` a `(web)/layout.tsx`, zúžit root layout.
- [ ] **Step 2:** `npx tsc --noEmit` a `npm run build` → bez chyb.
- [ ] **Step 3:** Dev server. `curl` na `/`, `/list`, `/artist`, `/ai-policy`, `/stat-se-umelcem`, `/zakulisi`, `/zpracovani-osobnich-udaju`, `/neexistuje` → 200/200/…/404 a v HTML je `id="main"` i navigace. Screenshot `/` porovnat s dneškem.
- [ ] **Step 4:** Commit `refactor(web): layout webu v route group (web), aby portfolia měla vlastní`.

### Task 4: Vykreslení portfolií z databáze (vevit-art)

**Files:**
- Create: `lib/portfolio/store.ts`, `app/(portfolio)/portfolios/[nick]/layout.tsx`, `app/(portfolio)/portfolios/[nick]/page.tsx`, `components/portfolio/*` (viz struktura)
- Test: `lib/portfolio/render.test.mjs` (čisté funkce view-modelu)

**Interfaces:**
- Consumes: Task 1 (`parsePortfolioContent`, `spotifyTrackId`, `paragraphs`, `PLATFORMS`), `artUrl` z `lib/art-token.ts`.
- Produces:
  - `export type Portfolio = { nick: string; design: DesignKey; protected: boolean; content: PortfolioContent }`
  - `export async function getPortfolio(nick: string): Promise<Portfolio | null>` (lenient parse, `null` když řádek chybí nebo `design` není známý).
  - `lib/portfolio/view.ts`: `export function heroActions(c: PortfolioContent, design: DesignKey): { label: string; href: string; kind: "primary" | "secondary" | "instagram" | "spotify"; external: boolean }[]`. Čistá funkce, testovaná.

- [ ] **Step 1: Padající testy `render.test.mjs`** pro `heroActions`:
  - **art3mis s instagramem a galerií** → `[{label:"Instagram", kind:"instagram", external:true}, {label:"Prohlédnout galerii", href:"#galerie", kind:"secondary"}]`.
  - **art3mis bez galerie a bez odkazů** → `[]`.
  - **anelly s release Mercy** → `[{label:"Poslechnout Mercy", href:"https://open.spotify.com/track/0pExs8qAnAcmwP2Vl29ps4", kind:"spotify"}, {label:"Mercy, nový singl", href:"#tvorba", kind:"secondary"}]`.
  - **anelly bez release** → `[]`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementovat `view.ts`, `store.ts` a stránku.
  - **Stránka:** `page.tsx` načte `getPortfolio`. `null` → `notFound()`. Podle `design` vykreslí `Art3misDesign` nebo `AnellyDesign`. `generateMetadata`: title `name`, `robots: { index: true }`.
  - **Layout:** `layout.tsx` je root layout skupiny (`<html lang="cs">`, `<body>`) a načte fonty z Global Constraints jako CSS proměnné.
  - **Designy:** přepsat 1:1 z `.dc.html`. Inline styly a `<style>` převést do CSS modulů, `style-hover` na `:hover`. Bubliny zkušeností Art3mis cyklicky `nth-child(3n+1|3n+2|3n+3)` a rámečky galerie `4n+…`. Odstavce přes `paragraphs()`. Patička `${name}, ${new Date().getFullYear()}`. Sekce bez dat se nevykreslí (galerie, O mně, release, links, bandImage, zkušenosti, kontaktní text). Formulář a patička se vykreslí vždy.
  - **Klientské komponenty:**
    - `PortfolioMenu`: hamburger, Escape, zavření po kliknutí na odkaz.
    - `PortfolioContactForm`: POST `/api/contact` s `source:"portfolio"`, `artistNick`, dnešní hlášky.
    - `PortfolioGuard`: jen když `protected`. Chování dnešního skriptu `GUARD` z `app/portfolios/[nick]/[file]/route.ts`, včetně napojení na `window.parent.__vvArtGuard`.
  - **Ikony:** `PlatformIcon` drží SVG cesty simple-icons pro 6 platforem. Pinterest se doplní ze simple-icons stejně jako ostatní.
- [ ] **Step 4:** `npm test` → PASS, `npx tsc --noEmit` → OK.
- [ ] **Step 5:** Vizuální kontrola: screenshoty `/portfolios/art3mis` a `/portfolios/anelly` (desktop + mobil) proti `baseline/`. Shoda layoutu, barev a písem. Mobilní menu se otevře a zavře.
- [ ] **Step 6:** Kontrola Review Focus 1 a 2. Dočasně (lokálně, bez commitu) podstrčit `getPortfolio` obsah s prázdnými seznamy a 5 zkušenostmi. Screenshot: bez prázdných sekcí, pátá bublina má styl druhé.
- [ ] **Step 7:** Commit `feat(portfolia): stránky portfolií z databáze ve stávajícím designu`.

### Task 5: Nové adresy a úklid starých portfolií (vevit-art)

**Files:**
- Modify: `lib/artists.ts` (`portfolioUrl: "/portfolios/art3mis"`, `"/portfolios/anelly"`), `next.config.ts` (odstranit `outputFileTracingIncludes` pro portfolia, přidat `redirects()`: `/portfolios/:nick/:file((?:.*)\\.dc\\.html)` → `/portfolios/:nick`, permanent), `components/ArtistPopupProvider.tsx` (ověřit selektor, který v iframe skrývá „Zpět na vevit.art“, a přizpůsobit ho novému markupu), `components/ArtGuard.tsx` (komentář o portfoliích).
- Delete: `app/portfolios/[nick]/[file]/route.ts`, `content/portfolios/`, `public/portfolios/art3mis/support.js`, `public/portfolios/anelly/support.js`.

- [ ] **Step 1:** Úpravy a mazání.
- [ ] **Step 2:** `curl -sI "localhost:3000/portfolios/anelly/Anelly%20Portfolio.dc.html"` → `308` s `location: /portfolios/anelly`. `/portfolios/neexistuje` → 404.
- [ ] **Step 3:** Popup na hlavní stránce (screenshot po kliknutí na kartu Anelly): portfolio se načte v iframe a vnitřní odkaz „Zpět“ je skrytý.
- [ ] **Step 4:** `npm run build` → OK. Commit `feat(portfolia): nové adresy, přesměrování starých, úklid HTML a support.js`.

### Task 6: Zpracování nahraného obrázku (vevit-art)

**Files:**
- Create: `lib/portfolio/process-request.ts`, `app/api/portfolio/process/route.ts`
- Modify: `package.json` (`sharp` do `dependencies`), `lib/process-artwork.ts` (nová funkce níže)
- Test: `lib/portfolio/process-request.test.mjs`

**Interfaces:**
- Produces:
  - `export function verifyProcessRequest(raw: string, signature: string | null, secret: string, now: number): { ok: true; nick: string; tmpPath: string } | { ok: false; status: 400 | 401; error: string }`
  - `export function signProcessRequest(body: string, secret: string): string` (pro testy a kopii ve web-app)
  - `lib/process-artwork.ts`: `export async function processArtworkWithSize(input: Buffer, opts: { artist: string; watermark?: boolean }): Promise<{ data: Buffer; width: number; height: number }>`
  - Endpoint `POST /api/portfolio/process` → `200 { path, width, height }` | `4xx/5xx { error }`, `cache-control: no-store`.

- [ ] **Step 1: Padající testy** `verifyProcessRequest`:
  - **platný podpis** → `ok`.
  - **jiný secret** → `401`.
  - **`exp` v minulosti** → `401`. **`exp` víc než 120 s dopředu** → `401`.
  - **`tmpPath` jiného nicku** (`portfolio-tmp/art3mis/…` pro `nick:"anelly"`) → `400`. Totéž pro **`..`** a pro **příponu `.gif`**. Platný vzor: `^portfolio-tmp/${nick}/[0-9a-f-]{36}\.(jpg|png|webp)$`.
  - **tělo delší než 512 znaků** → `400`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementovat funkce a endpoint.
  - Endpoint ověří požadavek (`ART_SSO_SECRET`) a načte `portfolios` (`protected`). Neexistující nick → `404`.
  - Stáhne `applications/<tmpPath>`. Nad 10 MB → `413`.
  - `processArtworkWithSize` (`artist` = `content.name || nick`, `watermark` = `protected`). Nečitelný obrázek → `422 „Obrázek se nepodařilo zpracovat.“`.
  - Uloží `art/<nick>/<randomUUID bez pomlček>.webp` a originál `art-originals/<nick>/<stejné id>.<ext>`, pak smaže tmp.
  - `export const runtime = "nodejs"`, `maxDuration = 30`.
- [ ] **Step 4:** `npm test` → PASS. Lokální smoke test: nahrát testovací JPEG do `applications/portfolio-tmp/anelly/<uuid>.jpg`, zavolat endpoint s podpisem (Node skript ve scratchpadu) → `200`, objekt v `art/anelly/` existuje. Pak ho i tmp smazat. *(Zápis do úložiště: soubor je dočasný a po testu se maže. Zmínit uživateli.)*
- [ ] **Step 5:** Commit `feat(portfolia): endpoint na zpracování nahraných obrázků`.

### Task 7: Schéma ve vevit-web-app

**Files:**
- Create: `src/lib/art/portfolio-content.ts` (bajtově stejná kopie `lib/portfolio/content.ts`, jen jiný komentář s cestou kopie)
- Test: `tests/unit/art-portfolio-content.test.mjs`

- [ ] **Step 1:** Zkopírovat soubor a do testu převzít z Task 1 tři testy: cizí cesta obrázku, jiná doména odkazu a `spotifyTrackId`. Navíc test, že obsah se shoduje s kopií ve vevit-art až na první komentář: čte `../../../vevit-art/lib/portfolio/content.ts`, pokud existuje, jinak `skip`.
- [ ] **Step 2:** `npm run test:unit -- --test-name-pattern=portfolio` → PASS.
- [ ] **Step 3:** Commit `feat(art): schéma obsahu portfolia (kopie z vevit-art)`.

### Task 8: Server editoru (vevit-web-app)

**Files:**
- Create: `src/lib/art/portfolio.ts` (server-only), `src/lib/art/portfolio-images.ts` (čisté), `src/app/account/api/art/portfolio/route.ts`, `…/portfolio/upload/route.ts`, `…/portfolio/process/route.ts`, `…/portfolio/image/route.ts`
- Test: `tests/unit/art-portfolio-images.test.mjs`

**Interfaces:**
- Consumes: Task 7, `isArtist`, `artCsrfValid`, `handleAccountRequest`, `json`, `art()` client ze `store.ts` (exportovat jako `artClient()`), `getArtProfile`.
- Produces:
  - `portfolio-images.ts`:
    - `export function imagePaths(c: PortfolioContent): Set<string>`
    - `export function removedImages(before: PortfolioContent, after: PortfolioContent): string[]`
    - `export function ownedNick(profile: { status: string; publicNick: string | null } | null): string | null` (vrátí nick jen u `accepted` s neprázdným `publicNick`)
    - `export function signProcessRequest(body: string, secret: string): string`
    - `export const PORTFOLIO_UPLOAD_MIME: Record<string, "jpg" | "png" | "webp">`, `PORTFOLIO_MAX_BYTES = 10 * 1024 * 1024`
  - `portfolio.ts`:
    - `export type OwnedPortfolio = { nick: string; design: DesignKey; protected: boolean; content: PortfolioContent; updatedAt: string }`
    - `getOwnedPortfolio(uid: string): Promise<OwnedPortfolio | null>`
    - `savePortfolio(uid: string, raw: unknown): Promise<{ ok: true } | { ok: false; error: { field: string; message: string } }>`: strict parse, update, potom smazání `removedImages` z `art` a `art-originals`. Originál se hledá prefixem id, protože přípona může být jiná.
    - `createPortfolioUpload(uid: string, type: string, size: number): Promise<{ tmpPath: string; signedUrl: string }>`
    - `processPortfolioUpload(uid: string, tmpPath: string): Promise<PortfolioImage-like { path; width; height }>`: POST na `${ART_API_URL ?? "https://vevit.art"}/api/portfolio/process`, UA `VeVit-Account/1.0`, timeout 25 s.
    - `readPortfolioImage(uid: string, path: string): Promise<Blob | null>`
  - API (všechny `handleAccountRequest`, `isArtist`, zápisy `artCsrfValid`):
    - `GET|PUT art/portfolio`
    - `POST art/portfolio/upload {type,size}`
    - `POST art/portfolio/process {tmpPath}`
    - `GET art/portfolio/image?path=` → obrázek, `cache-control: private, max-age=300`. Jen cesta v `imagePaths` vlastního portfolia.

- [ ] **Step 1: Padající testy** `portfolio-images`:
  - **`removedImages`:** po výměně `heroImage` a smazání jednoho díla vrátí přesně ty dvě cesty. Beze změny → `[]`.
  - **`ownedNick`:** `pending` → `null`. `accepted` s `null` nickem → `null`. `accepted` s `"anelly"` → `"anelly"`.
  - **`signProcessRequest`:** shodný výsledek jako stejná funkce ve vevit-art (pevný vektor: body `{"nick":"anelly","tmpPath":"portfolio-tmp/anelly/00000000-0000-0000-0000-000000000000.jpg","exp":1}`, secret `"x".repeat(32)`). Očekávanou hodnotu spočítat ve vevit-art a vložit do obou testů.
- [ ] **Step 2:** `npm run test:unit` → FAIL.
- [ ] **Step 3:** Implementovat. Chybové hlášky česky:
  - bez portfolia: `404 „K vašemu účtu zatím není připojené portfolio.“`
  - nepovolený typ: `422 „Nahrajte obrázek JPG, PNG nebo WEBP do 10 MB.“`
  - vevit-art nedostupné: `503 „Obrázek se teď nepodařilo zpracovat. Zkuste to prosím znovu.“`
- [ ] **Step 4:** `npm run test:unit` → PASS, `npm run typecheck` → OK, `npm run lint` → bez nových chyb.
- [ ] **Step 5:** Commit `feat(art): API pro úpravu portfolia a nahrávání obrázků`.

### Task 9: Editor v účtu (vevit-web-app)

**Files:**
- Create: `src/components/account/sections/art-portfolio.tsx`
- Modify: `src/app/account/(dashboard)/art/page.tsx` (načíst `getOwnedPortfolio`, předat dál), `src/components/account/sections/art.tsx` (vykreslit `<PortfolioEditor>` mezi `OffersCard` a `ProfileForm`, když portfolio existuje)

**Interfaces:**
- Consumes: Task 8 API, `useAccountApi`, `useSession().showToast`, stávající třídy (`card`, `card-heading`, `form-actions`, `btn …`, `settings-toggle`).
- Produces: `export function PortfolioEditor({ portfolio }: { portfolio: OwnedPortfolio })`

- [ ] **Step 1:** Implementovat editor.
  - Pole podle `DESIGN_FIELDS[design]` s popisky v češtině a počítadlem znaků podle `LIMITS`.
  - **Seznamy** (zkušenosti, odkazy, galerie): přidat, smazat, posunout ↑/↓.
  - **Odkazy:** výběr platformy z `PLATFORMS`.
  - **Obrázky:** náhled (`art/portfolio/image?path=` nebo objectURL čerstvě nahraného), tlačítko Vyměnit/Přidat (upload → PUT na signedUrl → process), povinný popis a Smazat. Po nahrání se obrázek drží ve stavu, uloží se až s formulářem.
  - **Release:** název, štítek, odkaz na Spotify (s nápovědou „Zkopírujte odkaz na skladbu ze Spotify“), předchozí singl (název + odkaz).
  - **Uložení:** PUT celé `content`. Chyba se zobrazí u pole podle `error.field` (scroll + focus). Úspěch: toast „Uloženo. Změny jsou na vevit.art vidět hned.“ a `router.refresh()`.
  - Odkaz „Zobrazit portfolio“ na `${ART_SITE_URL}/portfolios/${nick}`.
- [ ] **Step 2:** `npm run typecheck`, `npm run lint` → OK.
- [ ] **Step 3: End-to-end lokálně.** Oba dev servery (web-app s `ART_API_URL=http://localhost:3000`). Dočasně propojit testovací profil: `dev-00000000-test` → `status='accepted'`, `public_nick='anelly'`. **Zeptat se uživatele, je to změna DB.** Po testu vrátit `pending`/`null`. Přihlášení do účtu dle `.env.local` dev režimu (pokud není dev login, ověřit přes API voláním s testovací session z fixtures).
  - Přidat zkušenost, uložit → na `/portfolios/anelly` je nový řádek.
  - Vyměnit fotku → nová fotka na stránce, stará zmizela z bucketu.
  - Vrátit obsah do původního stavu.
- [ ] **Step 4:** Commit `feat(art): editor portfolia v účtu`.

### Task 10: Závěr

- [ ] **Step 1:** vevit-art `npm test`, `npx tsc --noEmit`, `npm run build`. vevit-web-app `npm run test:unit`, `npm run typecheck`, `npm run lint`.
- [ ] **Step 2:** Aktualizovat paměť projektu (`vevit-art-artist-accounts.md`: portfolia v DB, editor, `ART_API_URL`).
- [ ] **Step 3:** Shrnout uživateli, co je hotové, co čeká na nasazení (env `ART_API_URL` jen lokálně, produkce používá výchozí `https://vevit.art`) a ruční krok týmu (účty Anelly a Art3mis + `public_nick`).
