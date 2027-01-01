import { z } from "zod";
import { guarded, requireArtist } from "@/lib/studio/server/access";
import { getOwnPortfolio, saveOwnPortfolio } from "@/lib/studio/server/portfolio";
import { json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";
const input = z.object({ content: z.unknown(), basedOn: z.string().max(64) });

/** PUT /api/studio/portfolio: uloží celé portfolio přihlášeného umělce, na webu je hned. */
export function PUT(request: Request) {
  return guarded("portfolio", async () => {
    const a = await requireArtist(request);
    if (!a.ok) return a.response;
    const body = input.safeParse(await readJson(request));
    if (!body.success) return json({ error: "Neplatná data." }, 422);
    const own = await getOwnPortfolio(a.access.user.uid);
    if (!own) return json({ error: "Portfolio zatím nemáš zveřejněné." }, 404);
    const r = await saveOwnPortfolio(own, body.data.content, body.data.basedOn);
    return r.ok ? json({ updatedAt: r.updatedAt }) : json({ error: r.error, field: r.field }, r.status);
  });
}
