import { json, readJson, requireAdmin, UUID } from "@/lib/zakulisi/api";
import { guideInput } from "@/lib/zakulisi/schema";
import { deleteGuide, getGuideById, saveGuide } from "@/lib/zakulisi/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** PUT /api/zakulisi/guides/:id — admin uloží návod (koncept i zveřejněný). */
export async function PUT(request: Request, { params }: Ctx) {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return json({ error: "Návod nenalezen" }, 404);

  const parsed = guideInput.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message ?? "Neplatná data", field: parsed.error.issues[0]?.path[0] }, 422);
  }
  const result = await saveGuide(id, parsed.data);
  if (!result.ok && result.reason === "missing") return json({ error: "Návod nenalezen" }, 404);
  if (!result.ok) return json({ error: "Tato adresa už existuje. Zvolte jinou.", field: "slug" }, 409);
  return json({ ok: true, guide: result.guide });
}

/** DELETE /api/zakulisi/guides/:id — admin návod smaže. */
export async function DELETE(request: Request, { params }: Ctx) {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id) || !(await getGuideById(id))) return json({ error: "Návod nenalezen" }, 404);
  await deleteGuide(id);
  return json({ ok: true });
}
