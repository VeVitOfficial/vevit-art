import { listChannels } from "@/lib/studio/server/discord";
import { discordRoute } from "@/lib/studio/server/discord-route";
import { json } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";

/** GET: kanály, které správa pustila do aplikace. */
export function GET(request: Request) {
  return discordRoute(request, {}, async () => json({ channels: await listChannels() }));
}
