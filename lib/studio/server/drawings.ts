import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";

const TABLE = "studio_drawings";
const BUCKET = "studio-drawings";
export const MAX_DRAWINGS = 300;

export type DrawingRow = { id: string; title: string; rev: number; thumb: string | null; updated_at: string };
const bucket = () => supabaseAdmin().storage.from(BUCKET);

export async function listDrawings(uid: string): Promise<DrawingRow[]> {
  const { data, error } = await supabaseAdmin()
    .from(TABLE).select("id, title, rev, thumb, updated_at").eq("owner_uid", uid).order("updated_at", { ascending: false }).limit(MAX_DRAWINGS);
  if (error) throw error;
  return data ?? [];
}

async function row(uid: string, id: string): Promise<(DrawingRow & { path: string }) | null> {
  const { data, error } = await supabaseAdmin()
    .from(TABLE).select("id, title, rev, thumb, updated_at, path").eq("owner_uid", uid).eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

/** Podepsaná adresa pro nahrání. Každá verze má nový soubor, rozpracované nahrání tak nikdy nepoškodí uloženou kresbu. */
export async function uploadUrl(uid: string, id: string): Promise<{ url: string; path: string } | "full"> {
  const { count, error: countError } = await supabaseAdmin().from(TABLE).select("id", { count: "exact", head: true }).eq("owner_uid", uid).neq("id", id);
  if (countError) throw countError;
  if ((count ?? 0) >= MAX_DRAWINGS) return "full";
  const path = `${uid}/${id}/${crypto.randomUUID()}.json.gz`;
  const { data, error } = await bucket().createSignedUploadUrl(path);
  if (error) throw error;
  return { url: data.signedUrl, path };
}

/** Zapíše nahranou verzi. Vychází-li z jiné než poslední, vrátí „conflict“ a nic nezmění. */
export async function commitDrawing(
  uid: string, id: string, input: { title: string; thumb: string | null; base: number; path: string },
): Promise<{ rev: number } | "conflict" | "missing"> {
  const dir = `${uid}/${id}`;
  const name = input.path.slice(dir.length + 1);
  if (!input.path.startsWith(`${dir}/`) || !/^[0-9a-f-]{36}\.json\.gz$/.test(name)) return "missing";
  const { data: files, error: listError } = await bucket().list(dir, { search: name, limit: 1 });
  if (listError) throw listError;
  if (!files?.some((f) => f.name === name)) return "missing";

  const values = { title: input.title, thumb: input.thumb, path: input.path, updated_at: new Date().toISOString() };
  const db = supabaseAdmin().from(TABLE);
  if (input.base === 0) {
    const { error } = await db.insert({ id, owner_uid: uid, rev: 1, ...values });
    if (!error) return { rev: 1 };
    if (error.code !== "23505") throw error;
    await bucket().remove([input.path]);
    return "conflict";
  }
  const before = await row(uid, id);
  const { data, error } = await db.update({ ...values, rev: input.base + 1 })
    .eq("id", id).eq("owner_uid", uid).eq("rev", input.base).select("rev").maybeSingle();
  if (error) throw error;
  if (!data) {
    await bucket().remove([input.path]);
    return "conflict";
  }
  if (before && before.path !== input.path) await bucket().remove([before.path]);
  return { rev: data.rev };
}

export async function openDrawing(uid: string, id: string) {
  const r = await row(uid, id);
  if (!r) return null;
  const { data, error } = await bucket().createSignedUrl(r.path, 120);
  if (error) throw error;
  return { url: data.signedUrl, path: r.path, rev: r.rev, title: r.title, thumb: r.thumb };
}

export async function deleteDrawing(uid: string, id: string): Promise<void> {
  const r = await row(uid, id);
  if (!r) return;
  const { error } = await supabaseAdmin().from(TABLE).delete().eq("id", id).eq("owner_uid", uid);
  if (error) throw error;
  const { error: fileError } = await bucket().remove([r.path]);
  if (fileError) console.error("[studio/drawings] soubor po smazání", fileError.message);
}
