import "server-only";
import { isAllowedOrigin } from "@/lib/origin";
import { getPortalAccess, type PortalAccess } from "@/lib/zakulisi/access";

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Zápis ve správě Zákulisí: povolený původ + admin. Vrací přístup, nebo hotovou chybovou odpověď. */
export async function requireAdmin(
  request: Request
): Promise<{ ok: true; access: Extract<PortalAccess, { state: "ok" }> } | { ok: false; response: Response }> {
  if (!isAllowedOrigin(request)) return { ok: false, response: json({ error: "Nepovolený původ" }, 403) };
  const access = await getPortalAccess();
  if (access.state === "anon") return { ok: false, response: json({ error: "Přihlaste se VeVit účtem" }, 401) };
  if (access.state === "unavailable") return { ok: false, response: json({ error: "Přístup teď nejde ověřit." }, 503) };
  if (access.state !== "ok" || !access.admin) return { ok: false, response: json({ error: "Jen pro správu Zákulisí" }, 403) };
  return { ok: true, access };
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
