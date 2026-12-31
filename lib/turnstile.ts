import "server-only";
import type { TurnstileAction } from "./turnstile-actions";

/**
 * Ověření tokenu Cloudflare Turnstile: musí sedět úspěch, akce i doména (TURNSTILE_HOSTNAMES,
 * oddělené čárkou, v produkci nikdy localhost). Bez TURNSTILE_SECRET projde jen vývoj, produkce odmítá.
 */
export async function verifyTurnstile(request: Request, token: unknown, action: TurnstileAction): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET?.trim();
  if (!secret) {
    if (process.env.NODE_ENV !== "production") return true;
    console.error("[turnstile] TURNSTILE_SECRET chybí, formuláře se odmítají");
    return false;
  }
  const hostnames = (process.env.TURNSTILE_HOSTNAMES ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  if (hostnames.length === 0) {
    console.error("[turnstile] TURNSTILE_HOSTNAMES chybí, formuláře se odmítají");
    return false;
  }
  if (typeof token !== "string" || token === "" || token.length > 2048) return false;

  const ip = request.headers.get("x-real-ip");
  let result: { success?: boolean; action?: string; hostname?: string; "error-codes"?: string[] };
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
    });
    if (!res.ok) throw new Error(`siteverify ${res.status}`);
    result = await res.json();
  } catch (err) {
    console.error("[turnstile] ověření selhalo", err instanceof Error ? err.message : err);
    return false;
  }
  if (result.success === true && result.action === action && hostnames.includes(result.hostname ?? "")) return true;
  console.warn("[turnstile] odmítnuto", {
    errors: result["error-codes"],
    action: result.action,
    hostname: result.hostname,
  });
  return false;
}
