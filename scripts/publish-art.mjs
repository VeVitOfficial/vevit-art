// scripts/publish-art.mjs: zpracuje díla a nahraje je do soukromých bucketů Supabase.
//
//   art/<nick>/<soubor>.webp         max. 1600 px, bez EXIF/GPS, vodoznak, XMP se zákazem AI
//   art-originals/<nick>/<soubor>    originál v plné kvalitě (nikdy ven)
//
// Použití (Node 23.6+ kvůli importu .ts):
//   node --env-file=.env.local scripts/publish-art.mjs <nick> "<Jméno autora>" <soubor> [soubor…]
//   node scripts/publish-art.mjs --out=<složka> <nick> "<Jméno autora>" <soubor> [soubor…]
//        (jen zpracuje a uloží lokálně, nic nenahrává)
//   --bez-vodoznaku   webová verze bez vodoznaku (metadata se zákazem AI zůstávají)
//
// Na web se dílo dostane přes artPath v lib/artists.ts nebo přes obrázek v tabulce portfolios
// (cesta "<nick>/<soubor>.webp" podle artPathFor()). Obrázky portfolií si ale umělci obvykle
// nahrávají sami ve VeVit účtu (zpracování: app/api/portfolio/process).

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { processArtwork } from "../lib/process-artwork.ts";
import { ART_BUCKET, ART_ORIGINALS_BUCKET, artPathFor, isValidArtPath } from "../lib/art-path.ts";

const MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".heic": "image/heic",
};

const args = process.argv.slice(2);
const outArg = args.find((a) => a.startsWith("--out="));
const watermark = !args.includes("--bez-vodoznaku");
const [nick, artist, ...files] = args.filter((a) => !a.startsWith("--"));

if (!nick || !artist || files.length === 0) {
  console.error('Použití: node --env-file=.env.local scripts/publish-art.mjs [--out=<složka>] [--bez-vodoznaku] <nick> "<Jméno autora>" <soubor> [soubor…]');
  process.exit(1);
}

const outDir = outArg ? path.resolve(outArg.slice("--out=".length)) : null;
let supabase = null;
if (!outDir) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Chybí NEXT_PUBLIC_SUPABASE_URL nebo SUPABASE_SERVICE_ROLE_KEY (spusť s --env-file=.env.local).");
    process.exit(1);
  }
  supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

let failed = 0;
for (const file of files) {
  const artPath = artPathFor(nick, file);
  const ext = path.extname(file).toLowerCase();
  const originalPath = `${nick.toLowerCase()}/${path.basename(file).toLowerCase()}`;
  try {
    if (!isValidArtPath(artPath)) throw new Error(`neplatná cesta v bucketu: ${artPath}`);
    if (!MIME[ext]) throw new Error(`nepodporovaný formát: ${ext}`);

    const input = await readFile(file);
    const web = await processArtwork(input, { artist, watermark });

    if (outDir) {
      const target = path.join(outDir, artPath);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, web);
      console.log(`✓ ${file} → ${target} (${Math.round(web.length / 1024)} kB)`);
      continue;
    }

    const up = await supabase.storage
      .from(ART_BUCKET)
      .upload(artPath, web, { contentType: "image/webp", upsert: true });
    if (up.error) throw up.error;

    const orig = await supabase.storage
      .from(ART_ORIGINALS_BUCKET)
      .upload(originalPath, input, { contentType: MIME[ext], upsert: true });
    if (orig.error) throw orig.error;

    console.log(`✓ ${file} → ${ART_BUCKET}/${artPath} (${Math.round(web.length / 1024)} kB), ${ART_ORIGINALS_BUCKET}/${originalPath}`);
  } catch (err) {
    failed++;
    console.error(`✗ ${file}: ${err?.message ?? err}`);
  }
}

process.exit(failed ? 1 : 0);
