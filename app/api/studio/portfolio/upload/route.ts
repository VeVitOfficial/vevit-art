import { z } from "zod";
import { MAX_FILE_BYTES } from "@/lib/apply";
import { guarded, requireArtist } from "@/lib/studio/server/access";
import { UPLOAD_TYPES, getOwnPortfolio, portfolioUploadUrl } from "@/lib/studio/server/portfolio";
import { json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";
const input = z.object({ type: z.string().refine((t) => t in UPLOAD_TYPES), size: z.number().int().positive().max(MAX_FILE_BYTES) });

/** POST: podepsaná adresa pro nahrání obrázku do dočasného místa. Pak se volá /process. */
export function POST(request: Request) {
  return guarded("portfolio-upload", async () => {
    const a = await requireArtist(request);
    if (!a.ok) return a.response;
    const body = input.safeParse(await readJson(request));
    if (!body.success) return json({ error: "Nahraj prosím JPG, PNG nebo WEBP do 10 MB." }, 422);
    const own = await getOwnPortfolio(a.access.user.uid);
    return own ? json(await portfolioUploadUrl(own.nick, body.data.type)) : json({ error: "Portfolio zatím nemáš zveřejněné." }, 404);
  });
}
