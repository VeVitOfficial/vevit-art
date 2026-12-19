// lib/portfolio/process-request.ts: podepsaný požadavek vevit.cz → vevit.art na zpracování
// obrázku, který umělec nahrál do applications/portfolio-tmp/<nick>/.
//
// Podpis: base64url(HMAC-SHA256(ART_SSO_SECRET, "portfolio-process.v1." + tělo)) v hlavičce
// X-Art-Signature. Tělo {"nick","tmpPath","exp"}, exp = čas vypršení v ms (nejvýš 2 min dopředu).
// Stejná funkce signProcessRequest je i ve vevit-web-app (src/lib/art/portfolio-images.ts),
// shodu hlídá pevný testovací vektor v testech obou repozitářů.

import { createHmac, timingSafeEqual } from "node:crypto";

export const PROCESS_PREFIX = "portfolio-process.v1.";
const MAX_BODY = 512;
const MAX_AHEAD_MS = 120_000;
const NICK = /^[a-z0-9_-]{1,40}$/;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export function signProcessRequest(body: string, secret: string): string {
  return createHmac("sha256", secret).update(PROCESS_PREFIX + body).digest("base64url");
}

export type ProcessRequest =
  | { ok: true; nick: string; tmpPath: string }
  | { ok: false; status: 400 | 401; error: string };

export function verifyProcessRequest(raw: string, signature: string | null, secret: string, now: number): ProcessRequest {
  if (raw.length > MAX_BODY) return { ok: false, status: 400, error: "Příliš dlouhý požadavek." };
  if (!secret || secret.length < 16 || !signature) return { ok: false, status: 401, error: "Neplatný podpis." };
  const expected = Buffer.from(signProcessRequest(raw, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, status: 401, error: "Neplatný podpis." };
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return { ok: false, status: 400, error: "Neplatný požadavek." };
  }
  const { nick, tmpPath, exp } = (body ?? {}) as Record<string, unknown>;
  if (typeof exp !== "number" || exp < now || exp > now + MAX_AHEAD_MS) {
    return { ok: false, status: 401, error: "Platnost požadavku vypršela." };
  }
  if (typeof nick !== "string" || !NICK.test(nick)) return { ok: false, status: 400, error: "Neplatný požadavek." };
  if (typeof tmpPath !== "string" || !new RegExp(`^portfolio-tmp/${nick}/${UUID}\\.(jpg|png|webp)$`).test(tmpPath)) {
    return { ok: false, status: 400, error: "Neplatný soubor." };
  }
  return { ok: true, nick, tmpPath };
}
