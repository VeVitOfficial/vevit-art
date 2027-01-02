// Sestaví supabase/migrations/20261219010622_0010_seed_portfolios.sql z obsahu dnešních portfolií.
// Rozměry obrázků čte z bucketu "art" (jen čtení). Spuštění:
//   node --no-warnings --env-file=.env.local scripts/build-portfolio-seed.mjs
import { writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { ART_BUCKET, artPathFor } from "../lib/art-path.ts";
import { parsePortfolioContent } from "../lib/portfolio/content.ts";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function image(nick, file, alt) {
  const path = artPathFor(nick, file);
  const { data, error } = await supabase.storage.from(ART_BUCKET).download(path);
  if (error) throw new Error(`${path}: ${error.message}`);
  const meta = await sharp(Buffer.from(await data.arrayBuffer())).metadata();
  return { path, alt, width: meta.width, height: meta.height };
}

const art3mis = {
  v: 1,
  name: "Art3mis",
  tagline: "Ilustrátorka",
  intro: "Kreslím od dětství. Hlavní inspirací jsou pro mě anime a videoherní světy. Kreslím tužkou a fixy, čím dál víc i digitálně.",
  heroImage: await image("art3mis", "20251020_222528-605336dc.jpg", "Ukázka ilustrace od Art3mis"),
  gallery: await Promise.all([
    ["20230904_142532-13f92bb7.jpg", "Anime portrét"],
    ["20240422_103719-d5e59ee7.jpg", "Postava v černé bundě"],
    ["20250208_142629-82dfa0d8.jpg", "Silent Hill — Pyramid Head"],
    ["20250228_133536-a1775716.jpg", "Hermitcraft postava s kytarou"],
    ["20250624_181829-5fa510e7.jpg", "Geralt a Zteij — Zaklínač"],
    ["20250625_231200.jpg", "Postava v akci"],
    ["20251020_222528-605336dc.jpg", "Detail obličeje s hvězdami v očích"],
    ["20251126_181815-046bef48.jpg", "Hollow Knight postavy"],
    ["20260106_220425-9fe8b4e8.jpg", "Black Myth Wukong"],
    ["20260302_183811-aa3eb4ef.jpg", "Barevná koláž se symboly"],
    ["20260617_185124.jpg", "Ilustrace"],
  ].map(([f, alt]) => image("art3mis", f, alt))),
  aboutHeading: "Kreslím od dětství a pořád se učím nové věci.",
  aboutText:
    "Nejvíc mě táhne k anime a videoherním světům. Inspirují mě hlavně postavy, příběhy a atmosféra. Preferuji ilustraci před vším ostatním.\n\n" +
    "Používám hlavně tužky a fixy, ale čím dál víc si oblíbuji i digitální kresbu. Moje barvy jsou černá, bílá a červená.",
  links: [
    { platform: "instagram", url: "https://www.instagram.com/rakansmiella" },
    { platform: "pinterest", url: "https://pinterest.com/art3mis_dragon" },
  ],
  experiencesHeading: "Zkušenosti & plány",
  experiences: [
    { title: "Výstavy", text: "Zatím jsem žádnou výstavu nepořádala, ale chystám se na to." },
    { title: "Spolupráce", text: "S jinými umělci jsem zatím nespolupracovala, ale jsem otevřená novým příležitostem." },
    { title: "Učení", text: "Učím se individuálně skrz tvorbu ostatních umělců a jejich naučná videa." },
  ],
  contactHeading: "Ozvi se mi.",
  contactText: "Napiš mi kvůli zakázce, spolupráci, nebo jen pokecat o anime a hrách.",
};

const anelly = {
  v: 1,
  name: "Anelly",
  tagline: "pop, indie pop, christian pop",
  intro: "Zpěvačka a autorka písní z Prahy. Píšu hlavně o víře a o věcech, o kterých se moc nemluví.",
  heroImage: await image("anelly", "IMG_5636.jpeg", "Anelly na louce"),
  aboutHeading: "Odmalička hraju na klavír a hudba byla vždycky velká část mého života.",
  aboutText:
    "Nejvíc se do mé hudby prolíná moje víra a tu chci svou muzikou šířit dál. Chci inspirovat hlavně mladé lidi v ateistickém prostředí, aby se nebáli mluvit o tom, co je pro ně důležité a v Koho věří.",
  aboutHighlight: "Píšu songy, hraju a zpívám.",
  inspirations: "Gracie Abrams, Zoe Levert a Grace Runkle",
  aboutImage: await image("anelly", "IMG_5631.jpeg", "Portrét Anelly"),
  gallery: [],
  release: {
    title: "Mercy",
    label: "nový singl",
    spotifyUrl: "https://open.spotify.com/track/0pExs8qAnAcmwP2Vl29ps4",
    previous: { title: "Fading (videoklip na YouTube)", url: "https://youtu.be/nn9ocu0MKTk" },
  },
  links: [
    { platform: "spotify", url: "https://open.spotify.com/artist/1hRtVtzCpa0JZgCVt1Z3x0" },
    { platform: "applemusic", url: "https://music.apple.com/cz/artist/anelly/6768825855" },
    { platform: "youtube", url: "https://youtube.com/@anelly_musiic" },
    { platform: "instagram", url: "https://www.instagram.com/_anelly_music" },
    { platform: "tiktok", url: "https://www.tiktok.com/@_anelly_music" },
  ],
  bandImage: await image("anelly", "IMG_5609.jpeg", "Anelly v pohybu"),
  experiencesHeading: "Zkušenosti",
  experiences: [
    { title: "Hlas Česka", text: "Postoupila jsem až do semifinále. Byla to moje první velká zkušenost s jevištěm a kamerou." },
    { title: "Trhy & akce", text: "Pravidelná živá vystoupení s klavírem a kytarou, vlastní i převzatý repertoár." },
    { title: "Busking v Praze", text: "Hraju na ulici. Tam se nejrychleji naučíš, jak zaujmout kolemjdoucí." },
  ],
  contactHeading: "Chystám další singl.",
  contactText:
    "Ráda bych navázala spolupráci s dalšími umělci i producenty, se kterými by vznikl nový song. Pokud tě moje muzika zaujala, ozvi se.",
  contactInstagram: "https://www.instagram.com/_anelly_music",
};

const rows = [
  { nick: "art3mis", design: "art3mis", protected: true, content: art3mis },
  { nick: "anelly", design: "anelly", protected: false, content: anelly },
];

const lit = (s) => `'${s.replaceAll("'", "''")}'`;
let sql =
  "-- Vygenerováno skriptem scripts/build-portfolio-seed.mjs z původních portfolií (.dc.html).\n" +
  "-- Na produkci se pouští jednou; další změny dělají umělci v účtu na vevit.cz.\n\n";
for (const r of rows) {
  const parsed = parsePortfolioContent(r.content, r.nick, "strict");
  if (!parsed.ok) throw new Error(`${r.nick}: ${parsed.error.field}: ${parsed.error.message}`);
  sql +=
    `insert into public.portfolios (nick, design, protected, content)\nvalues (${lit(r.nick)}, ${lit(r.design)}, ${r.protected},\n` +
    `  ${lit(JSON.stringify(parsed.content))}::jsonb)\n` +
    "on conflict (nick) do update set design = excluded.design, protected = excluded.protected,\n" +
    "  content = excluded.content, updated_at = now();\n\n";
  console.log(r.nick, "ok:", parsed.content.gallery.length, "obrázků v galerii,", parsed.content.experiences.length, "zkušenosti");
}
await writeFile(new URL("../supabase/migrations/20261219010622_0010_seed_portfolios.sql", import.meta.url), sql);
console.log("zapsáno: supabase/migrations/20261219010622_0010_seed_portfolios.sql");
