import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { bearerToken, createAppCode, readAppCode, type AppCode } from "@/lib/app-login";
import { PATH_HEADER } from "@/lib/path-header";

/**
 * Přihlášení VeVit účtem (vevit.cz) přes jednorázový podepsaný ticket, stejně jako VeVit Games.
 *
 * 1. /api/auth/sso/start uloží do cookie náhodný state (+ kam se vrátit) a pošle prohlížeč
 *    na vevit.cz/account/api/art-sso?state=…
 * 2. vevit.cz přihlášenému vydá ticket base64url(JSON).HMAC(ART_SSO_SECRET), platný 60 s.
 * 3. /api/auth/sso ticket ověří (podpis, platnost, state z cookie, jednorázovost) a nastaví
 *    vlastní session cookie podepsanou ART_SESSION_SECRET.
 */

export const SESSION_COOKIE = "__Host-vvart";
export const STATE_COOKIE = "__Host-vvart-sso";
export const SESSION_TTL_S = 7 * 24 * 60 * 60;
export const STATE_TTL_S = 10 * 60;
/** Aplikace pro Android si token průběžně obnovuje, nejdéle 90 dní od přihlášení. */
export const APP_LOGIN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Volby pro smazání cookie s předponou __Host- (res.cookies.set(name, "", EXPIRED_HOST_COOKIE)).
 * Prohlížeč změnu takové cookie přijme jen se Secure a Path=/. Samotné res.cookies.delete()
 * Secure nepošle, prohlížeč smazání tiše zahodí a uživatel zůstane přihlášený.
 */
export const EXPIRED_HOST_COOKIE = { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 } as const;
export const SSO_TTL_MS = 60_000;
export const STATE_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

export type SessionUser = { uid: string; nick: string; email: string; name: string };
/** `app` = kdy se přihlásila aplikace pro Android; cookie prohlížeče ho nemá. */
type SessionPayload = SessionUser & { exp: number; app?: number };
export type SsoClaims = SessionUser & { exp: number; n: string; s: string };

function secret(name: "ART_SSO_SECRET" | "ART_SESSION_SECRET"): string {
  const value = process.env[name]?.trim() ?? "";
  if (value.length < 32) throw new Error(`${name} chybí nebo je kratší než 32 znaků`);
  return value;
}

export function isSsoConfigured(): boolean {
  return (process.env.ART_SSO_SECRET?.trim().length ?? 0) >= 32 && (process.env.ART_SESSION_SECRET?.trim().length ?? 0) >= 32;
}

const hmac = (body: string, key: string) => createHmac("sha256", key).update(body).digest("base64url");

function verifySigned(token: string, key: string): string | null {
  const dot = token.indexOf(".");
  if (dot < 1 || token.length > 4096) return null;
  const body = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(hmac(body, key));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return Buffer.from(body, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

const isStr = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

export type TicketResult = { ok: true; claims: SsoClaims } | { ok: false; reason: "tvar" | "podpis" | "vyprsel" };

export function verifyTicket(ticket: string, now = Date.now()): TicketResult {
  const json = verifySigned(ticket, secret("ART_SSO_SECRET"));
  if (json == null) return { ok: false, reason: "podpis" };
  let c: SsoClaims;
  try {
    c = JSON.parse(json) as SsoClaims;
  } catch {
    return { ok: false, reason: "tvar" };
  }
  if (
    !isStr(c.uid, 64) || !/^[0-9a-zA-Z-]{8,64}$/.test(c.uid) ||
    !isStr(c.nick, 120) || !isStr(c.email, 320) || !isStr(c.name, 200) ||
    !isStr(c.n, 64) || !isStr(c.s, 64) || typeof c.exp !== "number"
  ) {
    return { ok: false, reason: "tvar" };
  }
  // Ticket z budoucnosti delší než TTL je podezřelý stejně jako prošlý.
  if (c.exp < now || c.exp > now + SSO_TTL_MS) return { ok: false, reason: "vyprsel" };
  return { ok: true, claims: c };
}

export function createSessionToken(user: SessionUser, now = Date.now()): string {
  const payload: SessionPayload = { ...user, exp: now + SESSION_TTL_S * 1000 };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmac(body, secret("ART_SESSION_SECRET"))}`;
}

/** Token aplikace přihlášené v čase `since`; null, když je potřeba přihlásit se znovu. */
export function createAppToken(user: SessionUser, since: number, now = Date.now()): string | null {
  const exp = Math.min(now + SESSION_TTL_S * 1000, since + APP_LOGIN_TTL_MS);
  if (exp <= now) return null;
  const payload: SessionPayload = { uid: user.uid, nick: user.nick, email: user.email, name: user.name, exp, app: since };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmac(body, secret("ART_SESSION_SECRET"))}`;
}

export const issueAppCode = (user: SessionUser, challenge: string) => createAppCode(user, challenge, secret("ART_SESSION_SECRET"));
export const openAppCode = (code: string, verifier: string): AppCode | null => readAppCode(code, verifier, secret("ART_SESSION_SECRET"));

function readSessionToken(token: string | undefined, now = Date.now()): (SessionUser & { app?: number }) | null {
  if (!token || !isSsoConfigured()) return null;
  const json = verifySigned(token, secret("ART_SESSION_SECRET"));
  if (json == null) return null;
  try {
    const p = JSON.parse(json) as SessionPayload;
    if (typeof p.exp !== "number" || p.exp < now || !isStr(p.uid, 64)) return null;
    return {
      uid: p.uid, nick: p.nick ?? "", email: p.email ?? "", name: p.name ?? "",
      ...(typeof p.app === "number" ? { app: p.app } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Přihlášený uživatel z cookie nebo z tokenu aplikace, jinak null. Pro server komponenty i route handlery.
 * Požadavek s hlavičkou Bearer se na cookie nikdy nedívá: kontrola původu se u něj přeskakuje.
 */
export async function getSession(): Promise<(SessionUser & { app?: number }) | null> {
  const bearer = bearerToken((await headers()).get("authorization"));
  if (bearer !== null) return readSessionToken(bearer);
  const store = await cookies();
  return readSessionToken(store.get(SESSION_COOKIE)?.value);
}

export const newState = () => randomBytes(24).toString("base64url");

/** Bezpečná návratová cesta: jen relativní cesta na tomto webu. */
export function safeNext(raw: string | null | undefined, fallback = "/stat-se-umelcem"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  try {
    const u = new URL(raw, "https://vevit.art");
    if (u.origin !== "https://vevit.art") return fallback;
    // Kontrola až po normalizaci: z „/.//evil.com“ udělá URL cestu „//evil.com“,
    // kterou by prohlížeč v Location bral jako adresu cizího webu.
    if (u.pathname.startsWith("//") || u.pathname.includes("\\")) return fallback;
    return `${u.pathname}${u.search}`;
  } catch {
    return fallback;
  }
}

/** Právě otevřená stránka i s parametry; `path` je její známá cesta a záloha, když hlavička chybí. */
export async function currentPath(path: string): Promise<string> {
  const full = safeNext((await headers()).get(PATH_HEADER), path);
  return full === path || full.startsWith(`${path}?`) ? full : path;
}

export const accountUrl = () => (process.env.VEVIT_ACCOUNT_URL?.trim() || "https://www.vevit.cz").replace(/\/+$/, "");

/**
 * Hned po odeslání přihlášky požádá vevit.cz o rank „artist“ pro účet uchazeče, aby mu
 * ve VeVit účtu naskočila sekce VeVit Art. Podpis HMAC(ART_SSO_SECRET) s předponou
 * „art-rank.v1.“, takže ho nejde zaměnit za SSO ticket. Vrací, jestli se to povedlo;
 * přihláška platí i bez ranku (tým ho pak přidělí ručně).
 */
export async function requestArtistRank(uid: string): Promise<boolean> {
  try {
    const body = JSON.stringify({ uid, exp: Date.now() + 60_000 });
    const signature = createHmac("sha256", secret("ART_SSO_SECRET")).update(`art-rank.v1.${body}`).digest("base64url");
    const res = await fetch(`${accountUrl()}/account/api/art-rank`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Art-Signature": signature },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) console.error("art-rank: vevit.cz odpověděl", res.status);
    return res.ok;
  } catch (err) {
    console.error("art-rank: požadavek selhal", err);
    return false;
  }
}
