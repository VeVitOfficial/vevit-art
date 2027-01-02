import { z } from "zod";
import { DESIGN_FIELDS, LIMITS, PLATFORMS } from "@/lib/portfolio/content";
import { guarded, requireArtist } from "@/lib/studio/server/access";
import { getOwnPortfolio, previews, saveOwnPortfolio } from "@/lib/studio/server/portfolio";
import { json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";
const input = z.object({ content: z.unknown(), basedOn: z.string().max(64) });

/** GET: vlastní portfolio k úpravě v aplikaci pro Android i s pravidly, ať je nemusí mít zapsaná u sebe. */
export function GET(request: Request) {
  return guarded("portfolio", async () => {
    const a = await requireArtist(request);
    if (!a.ok) return a.response;
    const own = await getOwnPortfolio(a.access.user.uid);
    if (!own) return json({ portfolio: null });
    return json({
      portfolio: { ...own, previews: previews(own.content) },
      fields: DESIGN_FIELDS[own.design], limits: LIMITS,
      platforms: Object.entries(PLATFORMS).map(([id, p]) => ({ id, label: p.label })),
    });
  });
}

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
