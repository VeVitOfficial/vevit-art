import { z } from "zod";
import { DOC_MAX_BYTES } from "@/lib/studio/draw/doc";
import { guarded, requireArtist } from "@/lib/studio/server/access";
import { MAX_DRAWINGS, uploadUrl } from "@/lib/studio/server/drawings";
import { UUID, json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";
const input = z.object({ bytes: z.number().int().positive() });

/** POST: podepsaná adresa, na kterou prohlížeč nahraje kresbu rovnou do úložiště. */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded("drawing-upload", async () => {
    const a = await requireArtist(request);
    if (!a.ok) return a.response;
    const { id } = await params;
    const body = input.safeParse(await readJson(request));
    if (!UUID.test(id) || !body.success) return json({ error: "Neplatný požadavek." }, 422);
    if (body.data.bytes > DOC_MAX_BYTES) return json({ error: "Kresba má přes 25 MB, do účtu se nevejde. V zařízení zůstává uložená." }, 413);
    const r = await uploadUrl(a.access.user.uid, id);
    return r === "full" ? json({ error: `V účtu může být nejvýš ${MAX_DRAWINGS} kreseb. Smaž prosím některou starší.` }, 409) : json(r);
  });
}
