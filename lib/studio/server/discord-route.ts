import "server-only";
import { guarded, requireArtist, type ArtistAccess } from "@/lib/studio/server/access";
import { DiscordError, isDiscordConfigured } from "@/lib/studio/server/discord";
import { json } from "@/lib/zakulisi/api";

/** Společný začátek všech rout Discordu: přístup, nastavení a srozumitelné chyby. */
export function discordRoute(request: Request, opts: { admin?: boolean }, run: (a: ArtistAccess) => Promise<Response>): Promise<Response> {
  return guarded("discord", async () => {
    const a = await requireArtist(request, opts);
    if (!a.ok) return a.response;
    if (!isDiscordConfigured()) return json({ error: "Discord zatím není propojený.", setup: true }, 503);
    try {
      return await run(a.access);
    } catch (e) {
      if (!(e instanceof DiscordError)) throw e;
      console.error("[studio/discord] Discord odpověděl", e.status);
      if (e.status === 429) return json({ error: "Discord je teď zahlcený. Zkus to za chvilku." }, 429);
      if (e.status === 401) return json({ error: "Discord odmítl token bota. Správa ho musí nastavit znovu." }, 503);
      if (e.status === 403) return json({ error: "Bot na tohle nemá na Discordu oprávnění. Správa mu ho musí přidat v nastavení serveru nebo kanálu." }, 503);
      if (e.status === 404) return json({ error: "Na Discordu už to neexistuje." }, 404);
      return json({ error: "Discord teď neodpovídá. Zkus to za chvíli." }, 503);
    }
  });
}
