import { z } from "zod";
import { SNOWFLAKE } from "@/lib/studio/discord-format";
import { community, setChannels } from "@/lib/studio/server/discord";
import { discordRoute } from "@/lib/studio/server/discord-route";
import { json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";
const input = z.object({ channels: z.array(z.string().regex(SNOWFLAKE)).min(1).max(100), visible: z.boolean().optional(), canWrite: z.boolean().optional() });

/** PUT: správa kanály umělcům ukáže nebo skryje a určí, kam smějí psát. */
export function PUT(request: Request) {
  return discordRoute(request, { admin: true }, async () => {
    const body = input.safeParse(await readJson(request));
    if (!body.success) return json({ error: "Neplatný požadavek." }, 422);
    const { channels, ...want } = body.data;
    return (await setChannels(channels, want)) === "ok" ? json(await community(true)) : json({ error: "Takový kanál na serveru není." }, 404);
  });
}
