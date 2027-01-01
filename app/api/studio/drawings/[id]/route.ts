import { z } from "zod";
import { guarded, requireArtist } from "@/lib/studio/server/access";
import { commitDrawing, deleteDrawing, openDrawing } from "@/lib/studio/server/drawings";
import { UUID, json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

const commit = z.object({
  title: z.string().trim().min(1).max(120),
  thumb: z.string().max(200_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).nullable(),
  base: z.number().int().min(0),
  path: z.string().max(300),
});

/** Ověří přístup i tvar id a spustí obsluhu. */
function handle(request: Request, { params }: Props, run: (uid: string, id: string) => Promise<Response>) {
  return guarded("drawing", async () => {
    const a = await requireArtist(request);
    if (!a.ok) return a.response;
    const { id } = await params;
    return UUID.test(id) ? run(a.access.user.uid, id) : json({ error: "Kresba neexistuje." }, 404);
  });
}

export function GET(request: Request, props: Props) {
  return handle(request, props, async (uid, id) => {
    const d = await openDrawing(uid, id);
    return d ? json(d) : json({ error: "Kresba v účtu není." }, 404);
  });
}

/** PUT: potvrdí verzi nahranou přes /upload. 409 = v účtu je novější verze z jiného zařízení. */
export function PUT(request: Request, props: Props) {
  return handle(request, props, async (uid, id) => {
    const body = commit.safeParse(await readJson(request));
    if (!body.success) return json({ error: "Neplatná data kresby." }, 422);
    const r = await commitDrawing(uid, id, body.data);
    if (r === "conflict") return json({ error: "V účtu je novější verze z jiného zařízení." }, 409);
    if (r === "missing") return json({ error: "Kresba se nenahrála celá." }, 422);
    return json(r);
  });
}

export function DELETE(request: Request, props: Props) {
  return handle(request, props, async (uid, id) => {
    await deleteDrawing(uid, id);
    return json({ ok: true });
  });
}
