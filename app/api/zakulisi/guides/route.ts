import { json, readJson, requireAdmin } from "@/lib/zakulisi/api";
import { guideInput } from "@/lib/zakulisi/schema";
import { saveGuide } from "@/lib/zakulisi/store";

export const dynamic = "force-dynamic";

/** POST /api/zakulisi/guides — admin vytvoří návod. */
export async function POST(request: Request) {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const parsed = guideInput.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message ?? "Neplatná data", field: parsed.error.issues[0]?.path[0] }, 422);
  }
  const result = await saveGuide(null, parsed.data);
  if (!result.ok) return json({ error: "Tato adresa už existuje. Zvolte jinou.", field: "slug" }, 409);
  return json({ ok: true, guide: result.guide }, 201);
}
