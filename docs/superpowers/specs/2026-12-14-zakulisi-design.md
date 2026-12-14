# Zákulisí: portál s návody a tipy pro umělce VeVit Art

Datum: 2026-12-14 · Stav: návrh ke schválení · Repozitáře: `vevit-art` (hlavní část), `vevit-web-app` (ověření přístupu)

## Proč

VeVit Art se mění v agenturu pro začínající umělce všech oborů (kresba, hudba, psaní, cosplay…). Cílem je, aby jejich díla byla chráněná před AI i obyčejnou krádeží, aby zkušenější umělci radili nováčkům a aby se nováčci snáz prosadili (spolupráce, portfolio). Vše zdarma.

Zákulisí je místo, kde tohle know-how leží: návody od týmu a krátké tipy od samotných umělců. Je jen pro umělce VeVit Art. Povídání a dotazy zůstávají na Discordu.

## Cíle

- Přihlášený umělec s rankem `artist` (VeVit účet, vevit.cz) čte návody a tipy, filtruje je podle oboru a tématu a hledá v nich.
- Umělec pošle krátký tip. Tým ho zkontroluje (může opravit text), schválí nebo zamítne. Schválený tip se zobrazí pod uměleckým jménem autora.
- Admin píše a upravuje návody přímo na webu, bez programátora a bez nasazení.
- Obsah se nedostane ven: nikdo bez ranku ho nevidí, vyhledávače ho neindexují, AI roboti ho nedostanou.

## Ne-cíle (v1)

- Diskuze, komentáře, lajky (to je Discord).
- Celé návody od umělců. Umělci posílají jen tipy, návody píše tým.
- Obrázky a videa v návodech (jen text s formátováním a odkazy). Obrázky by potřebovaly vlastní chráněné úložiště.
- E-mail autorovi o schválení. Stav tipu vidí autor v Zákulisí.
- Změny hlavičky webu kromě nové položky v menu.

## Anti-cíle (selhání, i kdyby to „fungovalo“)

- Obsah Zákulisí je vidět bez přihlášení, je v Googlu nebo ve výstupech AI.
- Dovnitř se dostane účet bez ranku, nebo tam zůstane dlouho po odebrání ranku.
- Schvalování zabere víc času, než za to stojí (spam tipů, nepohodlná správa).
- Ze Zákulisí se stane druhý Discord.

## Přístupy, které jsme zvažovali

**Kdo píše obsah.** (1) Jen tým, obsah v kódu: nejrychlejší, ale každý článek přes programátora. (2) Píšou i umělci, tým schvaluje. **Vybráno (2)**, protože odpovídá myšlence „zkušení radí nováčkům“.

**Jak se schvaluje a píšou návody.** (1) Správa přímo v Zákulisí: fronta tipů s úpravou, editor návodů, e-mail o novém tipu. (2) Schvalování tlačítky v e-mailu, návody přes programátora: méně práce, ale tip nejde opravit a návody vždy přes nasazení. (3) Správa v admin konzoli na vevit.cz: dva projekty najednou bez přínosu. **Vybráno (1).**

**Kde portál běží.** Na vevit.art (`/zakulisi`), kde už funguje přihlášení VeVit účtem. Rank zná jen hlavní databáze na vevit.cz, proto vevit.cz dostane malý endpoint na ověření přístupu. *(Rozhodnutí buildera.)*

## Jak to funguje

### Stránky (vevit.art)

| Cesta | Kdo | Co |
|---|---|---|
| `/zakulisi` | umělec | Rozcestník: filtr obor + téma, hledání, „Začněte tady“ (až 3 zvýrazněné návody), seznam návodů podle témat, rychlé tipy, tlačítko „Přidat vlastní tip“ |
| `/zakulisi/[slug]` | umělec | Návod: obsah po straně (z nadpisů), text, „Navazuje“ (návody se stejným tématem) |
| `/zakulisi/pridat-tip` | umělec | Formulář tipu + „Moje tipy“ se stavem (čeká / zveřejněno / zamítnuto) |
| `/zakulisi/sprava` | admin | Fronta tipů ke schválení (upravit text, schválit, zamítnout), zveřejněné tipy (skrýt), seznam návodů |
| `/zakulisi/sprava/navody/novy`, `/zakulisi/sprava/navody/[id]` | admin | Editor návodu |

Vzhled podle schváleného náhledu (styl vevit.art: bílá „galerijní stěna“, serif titulky, hairline linky, zelený akcent; tmavý režim jako zbytek webu).

Bez přístupu stejná adresa ukáže:
- nepřihlášenému: „Jen pro umělce VeVit Art“ + „Přihlásit se VeVit účtem“ (návrat zpět do Zákulisí) + odkaz na přihlášku;
- přihlášenému bez ranku: „Sem zatím nemáte přístup“ + „Podat přihlášku“ + odhlášení;
- když vevit.cz neodpovídá: „Zákulisí je dočasně nedostupné“ (ne zamčená stránka, ať se umělec nelekne).

Položka „Zákulisí“ v menu je vidět všem; neumělce dovede na zamčenou stránku, která láká k přihlášce. *(Rozhodnutí buildera.)*

### Ověření přístupu

- **vevit.cz** (`vevit-web-app`): nový `POST /account/api/art-access`. Tělo `{uid, exp}`, hlavička `X-Art-Signature` = base64url(HMAC-SHA256(`ART_SSO_SECRET`, `"art-access.v1." + tělo`)), platnost 2 minuty, stejný vzor jako `art-rank`. Odpověď `{artist: boolean, admin: boolean}`: `artist` = rank `artist` (`isArtist`), `admin` = `hasPermission(access, "art.portal.manage")`, což dnes splní jen admini s `*`. Žádná změna databáze, žádné nové tajemství.
- **vevit.art**: přístup se zjistí z vevit.cz na serveru a uloží do paměti serveru (podle `uid`, platnost 5 minut; ukládají se jen jasné odpovědi, výpadek ne). Odebraný rank tak platí nejpozději do 5 minut. *(Rozhodnutí buildera při plánování: cookie by v serverových komponentách nešla nastavit bez přesměrování navíc; paměť je jednodušší a odvolání rychlejší.)*
- Každá stránka a každé API Zákulisí ověřuje přístup na serveru. Admin API navíc vyžadují `admin`.
- Lokální vývoj (`NODE_ENV=development`): testovací účet z `/api/auth/dev` dostane `artist` i `admin` bez volání vevit.cz.

### Data (Supabase `qbfwujnwpmyjjchzwwug`, migrace `0007_zakulisi.sql`)

Obě tabulky mají zapnuté RLS bez politik: čte a zapisuje jen server přes service role, stejně jako ostatní tabulky.

`portal_guides`: `id uuid`, `slug text unique`, `title`, `summary` (perex, max 300), `body` (Markdown, max 40 000), `topic` (pevný seznam), `disciplines text[]` (prázdné = všechny obory), `author_label` (např. „Tým VeVit Art“), `featured_rank smallint null` (1–3 = „Začněte tady“), `status` (`draft` | `published`), `created_at`, `updated_at`, `published_at`.

`portal_tips`: `id uuid`, `author_uid`, `author_name` (umělecké jméno v době odeslání), `discipline` (obor nebo `all`), `topic`, `body` (max 400), `status` (`pending` | `approved` | `rejected` | `hidden`), `created_at`, `reviewed_at`, `reviewed_by` (uid admina).

**Témata** (pevná, v kódu): Ochrana tvorby, Portfolio, Sociální sítě, Ceny a zakázky, Spolupráce, Začátky. **Obory**: seznam z přihlášky (`ARTIST_TYPES`, bez „Jiný obor“) + „Všechny obory“.

**Umělecké jméno autora**: `artist_profiles.data.nick` z přihlášky; bez profilu (rank přidělený ručně) přezdívka z VeVit účtu.

### Tipy

- Max 400 znaků, povinný obor a téma. Validace zod na serveru.
- Ochrana proti spamu: nejvýš 3 tipy „čeká na schválení“ na autora; kontrola původu (`isAllowedOrigin`).
- Nový tip pošle e-mail na info@vevit.art (Resend, stávající `lib/resend.ts`) s textem a odkazem do správy.
- Admin může text před schválením upravit. Zamítnutý tip autor vidí jako zamítnutý, ostatní ho nevidí. Zveřejněný tip jde skrýt.
- Rozcestník ukazuje nejnovější schválené tipy (filtrované stejně jako návody).

### Návody a editor

- Text v Markdownu (nadpisy, odstavce, seznamy, tučné, odkazy, citace). Vykreslení přes `react-markdown` bez povoleného HTML (nová závislost). Odkazy mimo vevit.art dostanou `rel="noopener noreferrer"` a otevřou se v novém okně.
- Editor: pole pro název, slug (vyplní se z názvu, jde upravit), perex, téma, obory, autor, „Začněte tady“ pořadí, text s přepínačem Psát / Náhled. Uložit jako koncept, zveřejnit, vrátit do konceptu, smazat (s potvrzením).
- Hledání: jednoduché, v názvu, perexu a textu návodů a v textu tipů (`ilike`), bez fulltextu.
- Čas čtení se spočítá z textu (200 slov/min).

### Ochrana obsahu

- Všechny cesty `/zakulisi` jsou dynamické (`force-dynamic`), `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow, noai, noimageai`, metadata `robots: noindex`.
- `public/robots.txt`: `Disallow: /zakulisi` pro všechny roboty; `/zakulisi` se nedává do sitemapy ani `llms.txt`.
- Stávající middleware s blokem AI robotů a firewall platí i tady.
- Patička Zákulisí: „Obsah Zákulisí je jen pro umělce VeVit Art. Prosíme, nešiřte ho dál.“

### První obsah

Builder připraví 3 návody jako **koncepty** (nezveřejněné), které tým projde a zveřejní: Jak chránit svou tvorbu před AI, Portfolio, které otevře dveře, Kolik si říct za zakázku. Bez vymyšlených citací skutečných umělců. *(Rozhodnutí buildera.)*

## Omezení

- Next.js 15.5 App Router, `middleware.ts` je Edge: do middleware nic z Node/Supabase. Ověření přístupu běží v serverových komponentách a route handlerech.
- Žádné worktree; vše v hlavním checkoutu `/home/vitekeee/Projects/vevit-art` (a `vevit-web-app`).
- Před každou změnou databáze se ptát (migrace 0007 do `qbfwujnwpmyjjchzwwug`). Hlavní databáze vevit.cz se nemění.
- Commit, push a nasazení jen na pokyn. Nasazení: nejdřív vevit.cz (endpoint), pak vevit.art; produkce se nasazuje z feature větve novým buildem z commitu (viz paměť o nasazování).
- Na vevit.art je v pracovním stromu necommitnutá ochrana děl (`feat/ochrana-proti-ai`). Zákulisí na ní staví ve stejné větvi, nebo se ochrana nejdřív commitne. Rozhodne uživatel před začátkem práce.
- Projekt nemá testovací framework. Ověření: `tsc`, `next build`, curl scénáře přístupu, Playwright průchod stránkami.

## Co zůstává na builderovi

Rozložení komponent, přesné texty hlášek, vzhled editoru v rámci stylu webu, slug pravidla, podoba e-mailu o novém tipu, pořadí položek v seznamech.
