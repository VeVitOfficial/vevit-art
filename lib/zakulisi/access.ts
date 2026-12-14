import "server-only";
import { createHmac } from "node:crypto";
import { accountUrl, getSession, type SessionUser } from "@/lib/auth";
import { getProfile } from "@/lib/db";
import { parseAccess } from "@/lib/zakulisi/text";

/**
 * Přístup do Zákulisí: přihlášený VeVit účet s rankem „artist“ (admin = oprávnění
 * art.portal.manage). Rank zná jen vevit.cz, proto se ptáme jeho endpointu
 * /account/api/art-access (HMAC jako u art-rank, předpona „art-access.v1.“).
 *
 * Odpověď si pamatujeme 5 minut v paměti serveru podle uid. Odebraný rank tak platí
 * nejpozději 5 minut. Výpadek vevit.cz se nekešuje a vrací stav „unavailable“.
 */

export type PortalAccess =
  | { state: "anon" }
  | { state: "denied"; user: SessionUser }
  | { state: "unavailable"; user: SessionUser }
  | { state: "ok"; user: SessionUser; admin: boolean };

const CACHE_MS = 5 * 60_000;
const DEV_UID = "dev-00000000-test";
const cache = new Map<string, { artist: boolean; admin: boolean; exp: number }>();

async function fetchAccess(uid: string): Promise<{ artist: boolean; admin: boolean } | null> {
  const secret = process.env.ART_SSO_SECRET?.trim() ?? "";
  if (secret.length < 32) return null;
  const body = JSON.stringify({ uid, exp: Date.now() + 60_000 });
  const signature = createHmac("sha256", secret).update(`art-access.v1.${body}`).digest("base64url");
  try {
    const res = await fetch(`${accountUrl()}/account/api/art-access`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Art-Signature": signature },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) {
      console.error("zakulisi: art-access odpověděl", res.status);
      return null;
    }
    return parseAccess(await res.json());
  } catch (err) {
    console.error("zakulisi: art-access selhal", err);
    return null;
  }
}

async function accessFor(uid: string): Promise<{ artist: boolean; admin: boolean } | null> {
  if (process.env.NODE_ENV === "development" && uid === DEV_UID) return { artist: true, admin: true };
  const hit = cache.get(uid);
  if (hit && hit.exp > Date.now()) return hit;
  const fresh = await fetchAccess(uid);
  if (fresh) cache.set(uid, { ...fresh, exp: Date.now() + CACHE_MS });
  return fresh;
}

/** Stav přístupu aktuálního požadavku. Volá ho každá stránka i každé API Zákulisí. */
export async function getPortalAccess(): Promise<PortalAccess> {
  const user = await getSession();
  if (!user) return { state: "anon" };
  const access = await accessFor(user.uid);
  if (!access) return { state: "unavailable", user };
  if (!access.artist && !access.admin) return { state: "denied", user };
  return { state: "ok", user, admin: access.admin };
}

/** Umělecké jméno z přihlášky, jinak přezdívka VeVit účtu. */
export async function artistNameFor(user: SessionUser): Promise<string> {
  const profile = await getProfile(user.uid).catch(() => null);
  return profile?.data.nick?.trim() || user.nick.trim() || "Umělec";
}
