// POST /api/portfolio/process: zpracování obrázku, který umělec nahrál ve VeVit účtu (vevit.cz).
//
// vevit.cz nahraje soubor podepsanou URL do applications/portfolio-tmp/<nick>/<uuid>.<ext>
// a zavolá tenhle endpoint s podpisem HMAC (lib/portfolio/process-request.ts). Tady se soubor
// stáhne, zkontroluje, zpracuje stejně jako ostatní díla (lib/process-artwork.ts: 1600 px, bez
// EXIF, XMP se zákazem AI, vodoznak podle portfolios.protected) a uloží do art/<nick>/<id>.webp,
// originál do art-originals. Dočasný soubor se smaže. Do portfolia se obrázek dostane až uložením
// obsahu v účtu (vrací se jen cesta a rozměry).

import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { APPLY_BUCKET } from "@/lib/apply";
import { ART_BUCKET, ART_ORIGINALS_BUCKET } from "@/lib/art-path";
import { processArtworkWithSize } from "@/lib/process-artwork";
import { verifyProcessRequest } from "@/lib/portfolio/process-request";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_BYTES = 10 * 1024 * 1024;
const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const FORMATS = new Set(["jpeg", "png", "webp"]);

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 1024) return reply({ error: "Příliš dlouhý požadavek." }, 400);
  const raw = await request.text();
  const v = verifyProcessRequest(raw, request.headers.get("x-art-signature"), process.env.ART_SSO_SECRET ?? "", Date.now());
  if (!v.ok) return reply({ error: v.error }, v.status);
  const { nick, tmpPath } = v;

  const db = supabaseAdmin();
  const { data: row, error: rowError } = await db.from("portfolios").select("protected, content").eq("nick", nick).maybeSingle();
  if (rowError) {
    console.error("[portfolio/process] portfolio", rowError.message);
    return reply({ error: "Obrázek se teď nepodařilo zpracovat." }, 503);
  }
  if (!row) return reply({ error: "Portfolio neexistuje." }, 404);

  const tmp = db.storage.from(APPLY_BUCKET);
  const removeTmp = () => tmp.remove([tmpPath]).then(({ error }) => error && console.error("[portfolio/process] tmp", error.message));
  const { data: file, error: dlError } = await tmp.download(tmpPath);
  if (dlError || !file) return reply({ error: "Nahraný soubor se nenašel. Zkuste ho nahrát znovu." }, 404);
  if (file.size > MAX_BYTES) {
    await removeTmp();
    return reply({ error: "Obrázek je větší než 10 MB." }, 413);
  }

  const input = Buffer.from(await file.arrayBuffer());
  let out: { data: Buffer; width: number; height: number };
  try {
    // Formát podle obsahu, ne podle přípony (např. SVG přejmenované na .jpg se odmítne).
    const meta = await sharp(input, { limitInputPixels: 100_000_000 }).metadata();
    if (!meta.format || !FORMATS.has(meta.format)) throw new Error(`format ${meta.format}`);
    const content = (row.content ?? {}) as { name?: unknown };
    const artist = typeof content.name === "string" && content.name.trim() ? content.name.trim() : nick;
    out = await processArtworkWithSize(input, { artist, watermark: row.protected !== false });
  } catch (e) {
    console.error("[portfolio/process] sharp", e instanceof Error ? e.message : e);
    await removeTmp();
    return reply({ error: "Obrázek se nepodařilo zpracovat. Nahrajte prosím JPG, PNG nebo WEBP." }, 422);
  }

  const id = randomUUID().replaceAll("-", "");
  const ext = tmpPath.slice(tmpPath.lastIndexOf(".") + 1);
  const path = `${nick}/${id}.webp`;
  const up = await db.storage.from(ART_BUCKET).upload(path, out.data, { contentType: "image/webp", upsert: false });
  if (up.error) {
    console.error("[portfolio/process] upload art", up.error.message);
    return reply({ error: "Obrázek se teď nepodařilo uložit. Zkuste to prosím znovu." }, 503);
  }
  const orig = await db.storage
    .from(ART_ORIGINALS_BUCKET)
    .upload(`${nick}/${id}.${ext}`, input, { contentType: MIME[ext] ?? "application/octet-stream", upsert: false });
  if (orig.error) console.error("[portfolio/process] upload original", orig.error.message);
  await removeTmp();

  return reply({ path, width: out.width, height: out.height });
}
