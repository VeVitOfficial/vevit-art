import { json, readJson, requireAdmin, UUID } from "@/lib/zakulisi/api";
import { tipReview } from "@/lib/zakulisi/schema";
import { reviewTip } from "@/lib/zakulisi/store";

export const dynamic = "force-dynamic";

const STATUS = { approve: "approved", reject: "rejected", hide: "hidden" } as const;

/** PATCH /api/zakulisi/tips/:id — admin schválí (případně s opraveným textem), zamítne nebo skryje tip. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const { id } = await params;
  if (!UUID.test(id)) return json({ error: "Tip nenalezen" }, 404);
  const parsed = tipReview.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "Neplatná data (text tipu 1 až 400 znaků)" }, 422);

  const tip = await reviewTip(id, {
    status: STATUS[parsed.data.action],
    body: parsed.data.action === "approve" ? parsed.data.body : undefined,
    reviewer: guard.access.user.uid,
  });
  if (!tip) return json({ error: "Tip nenalezen" }, 404);
  return json({ ok: true, tip });
}
