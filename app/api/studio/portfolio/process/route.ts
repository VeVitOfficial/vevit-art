import { z } from "zod";
import { artUrl } from "@/lib/art-token";
import { processPortfolioUpload } from "@/lib/portfolio/process-upload";
import { guarded, requireArtist } from "@/lib/studio/server/access";
import { getOwnPortfolio } from "@/lib/studio/server/portfolio";
import { json, readJson } from "@/lib/zakulisi/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
const input = z.object({ path: z.string().max(200) });

/** POST: nahraný obrázek zmenší, opatří vodoznakem a zákazem AI a vrátí cestu do portfolia. */
export function POST(request: Request) {
  return guarded("portfolio-process", async () => {
    const a = await requireArtist(request);
    if (!a.ok) return a.response;
    const body = input.safeParse(await readJson(request));
    const own = await getOwnPortfolio(a.access.user.uid);
    if (!own) return json({ error: "Portfolio zatím nemáš zveřejněné." }, 404);
    // Jen soubor z vlastní složky: cizí nick by sem nahrál dílo jiného umělce.
    const mine = body.success && new RegExp(`^portfolio-tmp/${own.nick}/[0-9a-f-]{36}\\.(jpg|png|webp)$`).test(body.data.path);
    if (!body.success || !mine) return json({ error: "Neplatný soubor." }, 422);
    const r = await processPortfolioUpload(own.nick, body.data.path, new URL(request.url).origin);
    return r.ok ? json({ ...r.image, url: artUrl(r.image.path) }) : json({ error: r.error }, r.status);
  });
}
