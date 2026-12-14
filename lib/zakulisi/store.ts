import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { GuideInput, TipInput } from "@/lib/zakulisi/schema";
import type { DisciplineId, TopicId } from "@/lib/zakulisi/taxonomy";

export type Guide = GuideInput & {
  id: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
};

export type TipStatus = "pending" | "approved" | "rejected" | "hidden";
export type Tip = TipInput & {
  id: string;
  author_uid: string;
  author_name: string;
  status: TipStatus;
  created_at: string;
  reviewed_at: string | null;
};

export type Filters = { topic?: TopicId; discipline?: DisciplineId; q?: string };

const db = () => supabaseAdmin();

/** Hledaný výraz do filtru PostgREST: bez znaků, které mají ve filtru význam. */
function searchTerm(q: string | undefined): string | null {
  const clean = (q ?? "").replace(/[,()%_*\\:."']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return clean.length >= 2 ? clean : null;
}

export async function listGuides(opts: Filters & { includeDrafts?: boolean } = {}): Promise<Guide[]> {
  let query = db().from("portal_guides").select("*");
  if (!opts.includeDrafts) query = query.eq("status", "published");
  if (opts.topic) query = query.eq("topic", opts.topic);
  if (opts.discipline) query = query.or(`disciplines.cs.{${opts.discipline}},disciplines.eq.{}`);
  const term = searchTerm(opts.q);
  if (term) query = query.or(`title.ilike.%${term}%,summary.ilike.%${term}%,body.ilike.%${term}%`);
  const { data, error } = await query.order("published_at", { ascending: false, nullsFirst: true });
  if (error) throw error;
  return (data ?? []) as Guide[];
}

export async function getGuideBySlug(slug: string): Promise<Guide | null> {
  const { data, error } = await db().from("portal_guides").select("*").eq("slug", slug).maybeSingle();
  if (error) throw error;
  return (data as Guide | null) ?? null;
}

export async function getGuideById(id: string): Promise<Guide | null> {
  const { data, error } = await db().from("portal_guides").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as Guide | null) ?? null;
}

/** Vytvoří (id = null) nebo uloží návod. Obsazená adresa → reason "slug". */
export async function saveGuide(
  id: string | null,
  input: GuideInput
): Promise<{ ok: true; guide: Guide } | { ok: false; reason: "slug" | "missing" }> {
  const previous = id ? await getGuideById(id) : null;
  if (id && !previous) return { ok: false, reason: "missing" };
  const published_at =
    input.status === "published" ? previous?.published_at ?? new Date().toISOString() : previous?.published_at ?? null;
  const row = { ...input, published_at };
  const { data, error } = id
    ? await db().from("portal_guides").update(row).eq("id", id).select("*").single()
    : await db().from("portal_guides").insert(row).select("*").single();
  if (error?.code === "23505") return { ok: false, reason: "slug" };
  if (error) throw error;
  return { ok: true, guide: data as Guide };
}

export async function deleteGuide(id: string): Promise<void> {
  const { error } = await db().from("portal_guides").delete().eq("id", id);
  if (error) throw error;
}

export async function listTips(opts: Filters & { status: TipStatus; limit?: number }): Promise<Tip[]> {
  let query = db().from("portal_tips").select("*").eq("status", opts.status);
  if (opts.topic) query = query.eq("topic", opts.topic);
  if (opts.discipline) query = query.in("discipline", [opts.discipline, "all"]);
  const term = searchTerm(opts.q);
  if (term) query = query.ilike("body", `%${term}%`);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(opts.limit ?? 100);
  if (error) throw error;
  return (data ?? []) as Tip[];
}

export async function listMyTips(uid: string): Promise<Tip[]> {
  const { data, error } = await db()
    .from("portal_tips")
    .select("*")
    .eq("author_uid", uid)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as Tip[];
}

export async function countPendingTips(uid: string): Promise<number> {
  const { count, error } = await db()
    .from("portal_tips")
    .select("id", { count: "exact", head: true })
    .eq("author_uid", uid)
    .eq("status", "pending");
  if (error) throw error;
  return count ?? 0;
}

export async function createTip(t: TipInput & { uid: string; name: string }): Promise<Tip> {
  const { data, error } = await db()
    .from("portal_tips")
    .insert({ author_uid: t.uid, author_name: t.name, body: t.body, discipline: t.discipline, topic: t.topic })
    .select("*")
    .single();
  if (error) throw error;
  return data as Tip;
}

/** Schválení, zamítnutí nebo skrytí tipu; null = tip neexistuje. */
export async function reviewTip(
  id: string,
  r: { status: Exclude<TipStatus, "pending">; body?: string; reviewer: string }
): Promise<Tip | null> {
  const patch: Record<string, string> = { status: r.status, reviewed_at: new Date().toISOString(), reviewed_by: r.reviewer };
  if (r.body) patch.body = r.body;
  const { data, error } = await db().from("portal_tips").update(patch).eq("id", id).select("*").maybeSingle();
  if (error) throw error;
  return (data as Tip | null) ?? null;
}
