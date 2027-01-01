import "server-only";
import { randomUUID } from "node:crypto";
import { APPLY_BUCKET } from "@/lib/apply";
import { ART_BUCKET, ART_ORIGINALS_BUCKET } from "@/lib/art-path";
import { processUpload } from "@/lib/process-artwork";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Zpracování obrázku nahraného do applications/portfolio-tmp/<nick>/. Společné pro editor ve VeVit účtu
// (/api/portfolio/process, podepsaný požadavek) a pro VeVit Ateliér (/api/studio/portfolio/process).
// Oprávnění k `nick` a tvar `tmpPath` ověřuje volající.

const MAX_BYTES = 10 * 1024 * 1024;
const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export type ProcessedImage = { path: string; width: number; height: number };
type Result = { ok: true; image: ProcessedImage } | { ok: false; status: number; error: string };
const fail = (status: number, error: string): Result => ({ ok: false, status, error });

export async function processPortfolioUpload(nick: string, tmpPath: string, origin: string): Promise<Result> {
  const db = supabaseAdmin();
  const { data: row, error: rowError } = await db.from("portfolios").select("protected, content").eq("nick", nick).maybeSingle();
  if (rowError) {
    console.error("[portfolio/process] portfolio", rowError.message);
    return fail(503, "Obrázek se teď nepodařilo zpracovat.");
  }
  if (!row) return fail(404, "Portfolio neexistuje.");

  const tmp = db.storage.from(APPLY_BUCKET);
  const removeTmp = () => tmp.remove([tmpPath]).then(({ error }) => error && console.error("[portfolio/process] tmp", error.message));
  const { data: file, error: dlError } = await tmp.download(tmpPath);
  if (dlError || !file) return fail(404, "Nahraný soubor se nenašel. Zkuste ho nahrát znovu.");
  if (file.size > MAX_BYTES) {
    await removeTmp();
    return fail(413, "Obrázek je větší než 10 MB.");
  }

  const input = Buffer.from(await file.arrayBuffer());
  let out: { data: Buffer; width: number; height: number };
  try {
    const content = (row.content ?? {}) as { name?: unknown };
    const artist = typeof content.name === "string" && content.name.trim() ? content.name.trim() : nick;
    out = await processUpload(input, { artist, watermark: row.protected !== false, origin });
  } catch (e) {
    console.error("[portfolio/process] image", e instanceof Error ? e.message : e);
    await removeTmp();
    return fail(422, "Obrázek se nepodařilo zpracovat. Nahrajte prosím JPG, PNG nebo WEBP.");
  }

  const id = randomUUID().replaceAll("-", "");
  const ext = tmpPath.slice(tmpPath.lastIndexOf(".") + 1);
  const path = `${nick}/${id}.webp`;
  const up = await db.storage.from(ART_BUCKET).upload(path, out.data, { contentType: "image/webp", upsert: false });
  if (up.error) {
    console.error("[portfolio/process] upload art", up.error.message);
    return fail(503, "Obrázek se teď nepodařilo uložit. Zkuste to prosím znovu.");
  }
  const orig = await db.storage
    .from(ART_ORIGINALS_BUCKET)
    .upload(`${nick}/${id}.${ext}`, input, { contentType: MIME[ext] ?? "application/octet-stream", upsert: false });
  if (orig.error) console.error("[portfolio/process] upload original", orig.error.message);
  await removeTmp();
  return { ok: true, image: { path, width: out.width, height: out.height } };
}
