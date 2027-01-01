import "server-only";
import { isAllowedOrigin } from "@/lib/origin";
import { json } from "@/lib/zakulisi/api";
import { getPortalAccess, type PortalAccess } from "@/lib/zakulisi/access";

export type ArtistAccess = Extract<PortalAccess, { state: "ok" }>;

/** API aplikace: přihlášený umělec (stejný přístup jako Zákulisí), u zápisu i povolený původ. */
export async function requireArtist(
  request: Request, opts: { admin?: boolean } = {},
): Promise<{ ok: true; access: ArtistAccess } | { ok: false; response: Response }> {
  const no = (error: string, status: number) => ({ ok: false as const, response: json({ error }, status) });
  if (request.method !== "GET" && !isAllowedOrigin(request)) return no("Nepovolený původ", 403);
  const access = await getPortalAccess();
  if (access.state === "anon") return no("Přihlaš se prosím VeVit účtem.", 401);
  if (access.state === "unavailable") return no("Přístup teď nejde ověřit. Zkus to za chvíli.", 503);
  if (access.state === "denied") return no("Ateliér je jen pro umělce VeVit Art.", 403);
  if (opts.admin && !access.admin) return no("Jen pro správu VeVit Art.", 403);
  return { ok: true, access };
}

/** Společné zachycení chyb: do logu detail, umělci srozumitelná věta. */
export async function guarded(where: string, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    console.error(`[studio/${where}]`, e instanceof Error ? e.message : e);
    return json({ error: "Teď se to nepovedlo. Zkus to prosím za chvíli." }, 503);
  }
}
