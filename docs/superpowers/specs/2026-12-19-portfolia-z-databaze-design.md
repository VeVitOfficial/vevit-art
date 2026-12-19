# Portfolia z databáze: umělci si je upravují sami

Datum: 2026-12-19 · Stav: návrh ke schválení · Repozitáře: `vevit-art` (data, vykreslení, zpracování obrázků), `vevit-web-app` (editor ve VeVit účtu)

## Proč

Portfolia umělců na vevit.art (zatím Art3mis a Anelly) jsou ručně psané HTML soubory a všechny texty i obrázky jsou v nich natvrdo. Každou změnu, třeba novou zkušenost, novou písničku nebo nové dílo, dnes musí udělat programátor. Cíl je, aby si umělec obsah svého portfolia upravoval sám ve VeVit účtu (vevit.cz → `/account/art`) a změna byla na vevit.art vidět hned.

Současný vzhled obou portfolií musí zůstat. Když umělec přidá položku do seznamu, objeví se ve stejném stylu jako ostatní: u Anelly nový řádek ve Zkušenostech, u Art3mis nová bublina nebo nové dílo v galerii.

## Cíle

- Veškerý obsah portfolií leží na serveru v databázi vevit-art (Supabase `qbfwujnwpmyjjchzwwug`). V HTML ani v kódu nezůstane nic natvrdo kromě designu.
- Umělec ve VeVit účtu upravuje všechny texty, seznamy (zkušenosti, odkazy na platformy, galerie) i obrázky (úvodní fotka, portrét, díla). Položky v seznamech přidává, maže a přeřazuje.
- Uložená změna je na vevit.art vidět hned. Bez schvalování a bez e-mailu týmu (rozhodnutí uživatele).
- Obě portfolia vypadají stejně jako teď (stav na větvi `feat/zakulisi` k 2026-12-19, necommitnuté úpravy: Art3mis v bublinkovém stylu, Anelly elegantní s Mercy, notovou osnovou a ikonami platforem).
- Nevyplněná nepovinná část se na stránce skryje. Například bez písničky zmizí přehrávač a bez zkušeností celá sekce.

## Ne-cíle

- Měnit rozložení nebo design z účtu. Design (barvy, písma, pořadí sekcí) dělá tým v kódu.
- Automatické portfolio pro nového umělce. Nový design dělá tým. Data jsou ale obecná, takže další design je jen nová komponenta.
- Schvalování změn, historie verzí nebo náhled před uložením.
- Upravovat údaje na kartě umělce na hlavní stránce vevit.art (`lib/artists.ts`: popis, obor, obrázek karty). Ty zůstávají v kódu.
- Formátování textu (tučné písmo, odkazy v textu). Jen prostý text, odstavce se oddělují prázdným řádkem.

## Anti-cíle (selhání, i kdyby to „fungovalo“)

- Umělec rozbije stránku. Například dlouhým textem, prázdným polem, smazáním všech položek nebo obrázkem s divným poměrem stran.
- Do stránky se dostane cizí kód nebo libovolný iframe (XSS, podvržený přehrávač).
- Umělec upraví cizí portfolio.
- Nahrané dílo obejde ochranu: originál nebo nezpracovaný soubor jde stáhnout, nebo u chráněného umělce chybí vodoznak.
- Přepsaná stránka vypadá jinak než dnešní.

## Přístupy, které jsme zvažovali

1. **Přepsat portfolia na stránky Next.js (vybráno uživatelem).** Každý design je React komponenta. Ta na serveru načte data z databáze a vykreslí hotové HTML. Seznamy se vykreslí samy a React automaticky ošetří text od uživatele. Editor i stránka sdílejí jeden tvar dat. Odpadne `support.js` (vygenerovaný dc-runtime, který si za běhu stahuje React z CDN). Nevýhoda: nejvíc práce na začátku a stránky už nejde upravovat v nástroji, ve kterém vznikly (`.dc.html`).
2. **Nechat HTML a data dosazovat v prohlížeči přes `support.js`.** Nejméně práce, ale závisí na vygenerovaném runtime, do kterého nevidíme (ošetření textu, nečekaná data), a obsah se skládá až v prohlížeči.
3. **Vlastní šablony vyplňované na serveru** (`[[o_mne]]`, bloky pro opakování). Vznikl by vlastní šablonovací systém, který musíme udržovat a hlídat u něj escapování. S podmínkami a seznamy roste složitost.

## Rozhodnuté části

### Data (vevit-art, nová migrace)

Nová tabulka `public.portfolios`, jeden řádek na portfolio:

| sloupec | typ | význam |
|---|---|---|
| `nick` | text PK | stejný jako `artist_profiles.public_nick` a `lib/artists.ts` nick (`art3mis`, `anelly`) |
| `design` | text | klíč designu: `art3mis` nebo `anelly`. Nastavuje tým. |
| `protected` | boolean | vodoznak na nahraných obrázcích a ochrana stránky (blokace pravého tlačítka, rozmazání, tisk). Art3mis `true`, Anelly `false`. Nastavuje tým, umělec ho nemění. |
| `content` | jsonb | obsah portfolia (schéma níže) |
| `updated_at` | timestamptz | |

RLS je zapnuté bez politik jako u ostatních tabulek. Čte a zapisuje jen server přes service role.

Migraci a naplnění (seed) obou portfolií současným obsahem z HTML musí před spuštěním schválit uživatel. Platí to pro každou změnu databáze.

### Obsah portfolia (`content`)

Jedno společné schéma pro všechny designy, s verzí `v: 1`. Každý design vykresluje jen pole, která používá, a editor ukazuje jen ta. Seznam polí na design je v kódu u designu. Společné schéma umožní přidat další design bez migrace.

Pole (všechna nepovinná, pokud není řečeno jinak):

- `name`: zobrazované jméno („Art3mis“, „Anelly“), povinné. Je v hlavičce, v úvodu a v patičce („Anelly, 2026“, rok je aktuální rok). *(Rozhodnutí při kontrole návrhu.)*
- `tagline`: krátký štítek v úvodu. Art3mis „Ilustrátorka“, Anelly „pop, indie pop, christian pop“ (stejný text i v patičce).
- `intro`: text v úvodu.
- `heroImage`: hlavní obrázek v úvodu.
- `aboutHeading`, `aboutText` (odstavce), `aboutHighlight` (zvýrazněná věta, Anelly „Píšu songy, hraju a zpívám.“), `inspirations` (Anelly), `aboutImage` (portrét Anelly).
- `gallery`: seznam obrázků (Art3mis).
- `release`: `title`, `label` („nový singl“) a `spotifyUrl` (adresa skladby na Spotify). Z ní se vykreslí přehrávač a tlačítka v úvodu („Poslechnout Mercy“, „Mercy, nový singl“). Navíc `previous` s `title` a `url` (předchozí singl s odkazem).
- `links`: seznam `{ platform, url }`, platform z pevného výčtu `spotify | applemusic | youtube | instagram | tiktok | pinterest`. Ikona i název se berou z výčtu.
- `bandImage`: fotka přes celou šířku (Anelly).
- `experiencesHeading` a `experiences`: seznam `{ title, text }`.
- `contactHeading`, `contactText`.
- `contactInstagram`: odkaz „Napsat na Instagramu“ (Anelly).

Obrázek: `{ path, alt, width, height }`. Hodnota `path` je cesta v bucketu `art`, `alt` je povinný popis pro nevidomé a rozměry slouží k poměru stran.

Validace na serveru při každém uložení i při čtení:

- Délky polí jsou omezené, například nadpis 120 znaků, odstavec 1500, zkušenost 600, max. 20 zkušeností, 60 děl v galerii a 10 odkazů.
- URL musí být `https://`. Odkazy na platformy musí vést na doménu dané platformy. `spotifyUrl` musí být adresa skladby `open.spotify.com/track/<id>` a přehrávač se skládá jen z `id`, nikdy přímo z URL od uživatele.
- Při čtení se neplatné části vynechají a stránka se vykreslí bez nich, nespadne.
- Schéma existuje ve dvou kopiích (`vevit-art/lib/portfolio/` a `vevit-web-app/src/lib/art/`), protože jde o dva repozitáře. Obě kopie nesou stejnou verzi `v` a v komentáři odkaz na tu druhou.

### Vykreslení (vevit-art)

- Každý design je serverová komponenta. Přepisuje se 1:1 z dnešních `.dc.html` (`content/portfolios/*`), takže výsledek musí vizuálně odpovídat dnešku.
- Interaktivní části jsou malé klientské komponenty: mobilní menu, kontaktní formulář (dnešní `/api/contact` s `artistNick`) a ochrana stránky.
- Nová adresa je `/portfolios/<nick>`. Staré adresy `/portfolios/<nick>/<Soubor>.dc.html` přesměrují (308) na novou. Popup na hlavní stránce (`ArtistPopupProvider`) a odkazy v `lib/artists.ts` přejdou na novou adresu.
- Portfolio nesmí mít navigaci, patičku ani lištu webu vevit.art. Dnes to jsou samostatné stránky, které se zobrazují i v iframe popupu.
- Stránka je dynamická (`force-dynamic`, `no-store`), takže změna je vidět hned. Obrázky jdou dál přes podepsané `/art-img` odkazy.
- **Stejný styl pro libovolný počet položek.** Dnes jsou styly napsané pro pevný počet položek: tři bubliny zkušeností u Art3mis (žlutá, modrá, mátová, každá jinak natočená a posunutá) a čtyři barvy rámečků v galerii. Styly se proto opakují cyklicky (`nth-child(3n+…)`, `4n+…`), takže čtvrtá zkušenost dostane styl první. *(Rozhodnutí při kontrole návrhu.)*
- **Tlačítka v úvodu se odvozují z dat.** U Art3mis tlačítko Instagram z `links` a tlačítko „Prohlédnout galerii“ jen když galerie není prázdná. U Anelly tlačítka z `release`. Odkazy u galerie Art3mis (Instagram, Pinterest) se berou z `links`. Když údaj chybí, tlačítko se nezobrazí. *(Rozhodnutí při kontrole návrhu.)*
- Písma jsou self-hostovaná a vždy s `latin-ext`. Art3mis používá Nunito, Anelly EB Garamond + Jost. Cormorant Garamond a Fredoka už nepoužívat, mají rozbité české háčky.
- Po přechodu zmizí `content/portfolios/*.dc.html`, `public/portfolios/*/support.js` a dnešní routa `app/portfolios/[nick]/[file]`.

### Editor (vevit-web-app, `/account/art`)

- Nová karta „Portfolio“ v sekci `/account/art`. Uvidí ji jen umělec s rankem `artist`, jehož `artist_profiles.status = 'accepted'` a `public_nick` ukazuje na existující řádek v `portfolios`. Upravovat jde jen to jedno portfolio. Párování se ověřuje na serveru při každém čtení i zápisu.
- Formulář ukazuje pole podle `design`. U seznamů jde položky přidat, smazat a posunout nahoru nebo dolů. U obrázků je náhled, výměna, smazání a pole pro popis.
- Uložení: `PUT /account/api/art/portfolio`, validace stejným schématem, zápis do `portfolios.content`. Při chybě dostane uživatel hlášku u konkrétního pole. Uložení přepíše celé `content` (žádné slučování po částech).
- Náhledy současných obrázků v editoru: `/art-img` je jen pro vevit.art, proto editor dostane vlastní routu na vevit.cz. Ta za přihlášeného umělce stáhne zmenšený obrázek z bucketu `art` přes service key a vrátí ho jen vlastníkovi portfolia.
- Odkaz „Zobrazit portfolio“ vede na `https://vevit.art/portfolios/<nick>`.

### Nahrávání obrázků

1. Prohlížeč si řekne o podepsanou URL (`/account/api/art/portfolio/upload`, max. 10 MB, jen JPEG/PNG/WEBP) a soubor nahraje rovnou do úložiště vevit-art do dočasného místa: soukromý bucket `applications`, předpona `portfolio-tmp/<nick>/`. *(Rozhodnutí při kontrole návrhu.)* Stejně to dnes funguje u přihlášky: tělo funkce na Vercelu má limit 4,5 MB.
2. Server vevit.cz zavolá vevit-art endpoint `POST /api/portfolio/process`, podepsaný HMAC stejně jako dnešní `art-rank`. Použije sdílený `ART_SSO_SECRET` s vlastní předponou (např. `portfolio-process.v1.`), platnost 2 minuty.
3. vevit-art soubor stáhne a zpracuje přes `lib/process-artwork.ts`. Pozor: `sharp` je dnes ve vevit-art jen v `devDependencies` (používá ho lokální skript), pro zpracování na serveru musí do `dependencies`. Soubor zpracuje (`watermark` podle `portfolios.protected`). Výsledek uloží do `art/<nick>/<náhodné-id>.webp`, originál do `art-originals` a dočasný soubor smaže. Vrátí `path`, `width` a `height`.
4. Editor si cestu podrží a uloží ji s formulářem. Každý nahraný obrázek dostane nové náhodné jméno, takže se nepřepisuje nic, co už je v mezipaměti prohlížečů (`/art-img` má `max-age=600`).
5. Při uložení server porovná staré a nové cesty obrázků. Obrázky, které z portfolia zmizely, smaže z `art` i `art-originals`. Obrázky nahrané a nikdy neuložené (zavřený formulář) se tolerují. Úklid sirotků není ve v1.

### Přechod

- Naplnit `portfolios` pro `art3mis` a `anelly` přesně dnešním obsahem (texty z HTML na větvi `feat/zakulisi`, obrázky už v bucketu `art`). Popisky děl pro nevidomé jsou ze seznamu `artworks`, rozměry z bucketu.
- Anelly a Art3mis zatím nemají VeVit účet ani řádek v `artist_profiles`. Portfolio funguje i bez toho. Editor se jim zpřístupní, až si založí účet a podají přihlášku a tým nastaví `status = 'accepted'` a `public_nick`. To je ruční krok týmu, mimo tuto práci.
- Nasazení: obě produkce se dnes nasazují ručně z feature větví (viz poznámky v paměti projektu). Nasazuje se až po odsouhlasení uživatelem.

## Ponecháno na builderovi

- Pojmenování souborů, komponent a API, rozdělení na commity, zda použít zod (vevit-art ho má, vevit-web-app ne).
- Jak zařídit, aby portfolio nemělo layout webu (route group s vlastním root layoutem nebo jiné čisté řešení v Next.js 15.5).
- Přesné limity délek. Návrh výše je výchozí bod.
- Podoba editoru v rámci stávajícího stylu `/account/art` (Next.js 16 ve vevit-web-app: před psaním kódu číst `node_modules/next/dist/docs/`).
- Testy: validace schématu, ověření vlastnictví při zápisu, HMAC endpointu, skrytí prázdných sekcí, přesměrování starých adres.
