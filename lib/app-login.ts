import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Přihlášení aplikace VeVit Ateliér pro Android přes prohlížeč (PKCE).
 *
 * 1. Aplikace si vymyslí tajný `verifier` a otevře /api/auth/app?challenge=SHA256(verifier).
 * 2. Web přihlášenému vydá kód podepsaný na 60 s a vázaný na challenge a vrátí ho do aplikace.
 * 3. Aplikace kód s `verifier` jednou vymění za svůj token (Authorization: Bearer).
 *
 * Kód zachycený cestou je bez `verifier` k ničemu. Soubor je bez závislostí, aby šel testovat.
 */

export const APP_CODE_TTL_MS = 60_000;
export const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const PREFIX = "app-code.v1.";

type AppUser = { uid: string; nick: string; email: string; name: string };
export type AppCode = AppUser & { exp: number; n: string; ch: string };

const sign = (body: string, key: string) => createHmac("sha256", key).update(PREFIX + body).digest("base64url");

const equal = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function createAppCode(user: AppUser, challenge: string, key: string, now = Date.now()): string {
  const code: AppCode = {
    uid: user.uid, nick: user.nick, email: user.email, name: user.name,
    exp: now + APP_CODE_TTL_MS, n: randomBytes(24).toString("base64url"), ch: challenge,
  };
  const body = Buffer.from(JSON.stringify(code)).toString("base64url");
  return `${body}.${sign(body, key)}`;
}

/** Kód po ověření podpisu, platnosti a `verifier`; jednorázovost hlídá volající podle `n`. */
export function readAppCode(raw: string, verifier: string, key: string, now = Date.now()): AppCode | null {
  const [body, signature, rest] = raw.split(".");
  if (!body || !signature || rest !== undefined || raw.length > 4096) return null;
  if (!equal(signature, sign(body, key))) return null;
  try {
    const c = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AppCode;
    if (typeof c.exp !== "number" || c.exp < now || c.exp > now + APP_CODE_TTL_MS) return null;
    return equal(c.ch, createHash("sha256").update(verifier).digest("base64url")) ? c : null;
  } catch {
    return null;
  }
}

/** Token z hlavičky `Authorization: Bearer …`; null = požadavek se hlásí cookie. */
export function bearerToken(authorization: string | null): string | null {
  return /^Bearer\s+(.*)$/i.exec(authorization ?? "")?.[1].trim() ?? null;
}
