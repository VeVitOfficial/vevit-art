import { z } from "zod";
import { guarded, requireArtist } from "@/lib/studio/server/access";
import { markGuide } from "@/lib/studio/server/guides";
import { UUID, json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";
const input = z.object({ saved: z.boolean().optional(), read: z.literal(true).optional() });

/** PUT: uloží návod na později nebo ho označí jako přečtený. */
export function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("guide", async () => {
    const a = await requireArtist(request);
    if (!a.ok) return a.response;
    const { id } = await params;
    const body = input.safeParse(await readJson(request));
    if (!UUID.test(id) || !body.success) return json({ error: "Neplatný požadavek." }, 422);
    return (await markGuide(a.access.user.uid, id, body.data)) === "ok" ? json({ ok: true }) : json({ error: "Návod už neexistuje." }, 404);
  });
}
