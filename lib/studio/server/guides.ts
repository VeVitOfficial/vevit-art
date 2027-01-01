import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type GuideMark = { saved: boolean; read: boolean };

/** Uložené a přečtené návody umělce. Při chybě prázdné: Zákulisí musí jít číst i bez nich. */
export async function guideMarks(uid: string): Promise<Record<string, GuideMark>> {
  const { data, error } = await supabaseAdmin().from("studio_guide_marks").select("guide_id, saved, read_at").eq("uid", uid);
  if (error) {
    console.error("[studio/guides]", error.message);
    return {};
  }
  return Object.fromEntries(data.map((r) => [r.guide_id, { saved: r.saved, read: r.read_at !== null }]));
}

export async function markGuide(uid: string, guideId: string, m: { saved?: boolean; read?: true }): Promise<"ok" | "missing"> {
  const row: Record<string, unknown> = { uid, guide_id: guideId };
  if (m.saved !== undefined) row.saved = m.saved;
  if (m.read) row.read_at = new Date().toISOString();
  const { error } = await supabaseAdmin().from("studio_guide_marks").upsert(row, { onConflict: "uid,guide_id" });
  if (error?.code === "23503") return "missing"; // návod mezitím správa smazala
  if (error) throw error;
  return "ok";
}
