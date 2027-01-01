import "server-only";
import { APPLY_BUCKET } from "@/lib/apply";
import { ART_BUCKET, ART_ORIGINALS_BUCKET } from "@/lib/art-path";
import { artUrl } from "@/lib/art-token";
import { getProfile } from "@/lib/db";
import { isDesignKey, parsePortfolioContent, type DesignKey, type PortfolioContent } from "@/lib/portfolio/content";
import { imagePaths, removedImages } from "@/lib/studio/portfolio-images";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Portfolio přihlášeného umělce. Stejná pravidla jako editor ve VeVit účtu (spec 2026-12-19):
// jen přijatý umělec, jehož public_nick má řádek v portfolios, a vždy jen to jeho.

export type OwnPortfolio = { nick: string; design: DesignKey; content: PortfolioContent; updatedAt: string };

export async function getOwnPortfolio(uid: string): Promise<OwnPortfolio | null> {
  const profile = await getProfile(uid);
  if (profile?.status !== "accepted" || !profile.public_nick) return null;
  const { data, error } = await supabaseAdmin()
    .from("portfolios").select("nick, design, content, updated_at").eq("nick", profile.public_nick).maybeSingle();
  if (error) throw error;
  if (!data || !isDesignKey(data.design)) return null;
  const parsed = parsePortfolioContent(data.content, data.nick, "lenient");
  return parsed.ok ? { nick: data.nick, design: data.design, content: parsed.content, updatedAt: data.updated_at } : null;
}

/** Podepsané adresy náhledů (platí 10 až 20 minut). */
export const previews = (c: PortfolioContent): Record<string, string> => Object.fromEntries(imagePaths(c).map((p) => [p, artUrl(p)]));

export type SaveResult =
  | { ok: true; updatedAt: string; content: PortfolioContent }
  | { ok: false; status: number; error: string; field?: string };

export async function saveOwnPortfolio(own: OwnPortfolio, raw: unknown, basedOn: string): Promise<SaveResult> {
  const parsed = parsePortfolioContent(raw, own.nick, "strict");
  if (!parsed.ok) return { ok: false, status: 422, error: parsed.error.message, field: parsed.error.field };
  const updatedAt = new Date().toISOString();
  // Podmínka na updated_at: úprava otevřená i ve VeVit účtu nebo na jiném zařízení se nepřepíše.
  const { data, error } = await supabaseAdmin()
    .from("portfolios").update({ content: parsed.content, updated_at: updatedAt })
    .eq("nick", own.nick).eq("updated_at", basedOn).select("updated_at").maybeSingle();
  if (error) throw error;
  if (!data) return { ok: false, status: 409, error: "Portfolio se mezitím změnilo jinde. Načti stránku znovu, ať o nic nepřijdeš." };
  await removeImages(own.nick, removedImages(own.content, parsed.content));
  return { ok: true, updatedAt: data.updated_at, content: parsed.content };
}

/** Obrázky odebrané z portfolia zmizí z webu i z originálů. Chyba uložení neruší, jen se zapíše do logu. */
async function removeImages(nick: string, paths: string[]): Promise<void> {
  if (!paths.length) return;
  const storage = supabaseAdmin().storage;
  const { error } = await storage.from(ART_BUCKET).remove(paths);
  if (error) console.error("[studio/portfolio] mazání", error.message);
  for (const p of paths) {
    const id = p.slice(nick.length + 1).replace(/\.webp$/, "");
    const { data } = await storage.from(ART_ORIGINALS_BUCKET).list(nick, { search: id, limit: 10 });
    const names = (data ?? []).map((f) => f.name).filter((n) => n.replace(/\.[^.]+$/, "") === id);
    if (names.length) await storage.from(ART_ORIGINALS_BUCKET).remove(names.map((n) => `${nick}/${n}`));
  }
}

export const UPLOAD_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function portfolioUploadUrl(nick: string, type: string): Promise<{ url: string; path: string }> {
  const path = `portfolio-tmp/${nick}/${crypto.randomUUID()}.${UPLOAD_TYPES[type]}`;
  const { data, error } = await supabaseAdmin().storage.from(APPLY_BUCKET).createSignedUploadUrl(path);
  if (error) throw error;
  return { url: data.signedUrl, path };
}
