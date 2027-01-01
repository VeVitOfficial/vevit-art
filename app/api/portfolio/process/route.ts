// POST /api/portfolio/process: zpracování obrázku, který umělec nahrál ve VeVit účtu (vevit.cz).
//
// vevit.cz nahraje soubor podepsanou URL do applications/portfolio-tmp/<nick>/<uuid>.<ext>
// a zavolá tenhle endpoint s podpisem HMAC (lib/portfolio/process-request.ts). Tady se soubor
// stáhne, zkontroluje, zpracuje stejně jako ostatní díla (lib/process-artwork.ts: 1600 px, bez
// EXIF, XMP se zákazem AI, vodoznak podle portfolios.protected) a uloží do art/<nick>/<id>.webp,
// originál do art-originals. Dočasný soubor se smaže. Do portfolia se obrázek dostane až uložením
// obsahu v účtu (vrací se jen cesta a rozměry). Zpracování samotné: lib/portfolio/process-upload.ts.

import { verifyProcessRequest } from "@/lib/portfolio/process-request";
import { processPortfolioUpload } from "@/lib/portfolio/process-upload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 1024) return reply({ error: "Příliš dlouhý požadavek." }, 400);
  const raw = await request.text();
  const v = verifyProcessRequest(raw, request.headers.get("x-art-signature"), process.env.ART_SSO_SECRET ?? "", Date.now());
  if (!v.ok) return reply({ error: v.error }, v.status);
  const r = await processPortfolioUpload(v.nick, v.tmpPath, new URL(request.url).origin);
  return r.ok ? reply(r.image) : reply({ error: r.error }, r.status);
}
