import { community } from "@/lib/studio/server/discord";
import { discordRoute } from "@/lib/studio/server/discord-route";
import { json } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";

/** GET: server a jeho kanály po kategoriích. Správa dostane i ty, které umělci nevidí. */
export function GET(request: Request) {
  return discordRoute(request, {}, async (a) => json(await community(a.admin)));
}
