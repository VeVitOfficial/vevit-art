import { z } from "zod";
import { SNOWFLAKE } from "@/lib/studio/discord-format";
import { adminChannels, setChannel } from "@/lib/studio/server/discord";
import { discordRoute } from "@/lib/studio/server/discord-route";
import { json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";
const input = z.object({ channel: z.string().regex(SNOWFLAKE), enabled: z.boolean(), canWrite: z.boolean() });

/** Správa: které kanály serveru jsou v aplikaci a kam se z ní smí psát. */
export function GET(request: Request) {
  return discordRoute(request, { admin: true }, async () => json({ channels: await adminChannels() }));
}

export function PUT(request: Request) {
  return discordRoute(request, { admin: true }, async () => {
    const body = input.safeParse(await readJson(request));
    if (!body.success) return json({ error: "Neplatný požadavek." }, 422);
    const r = await setChannel(body.data.channel, { enabled: body.data.enabled, canWrite: body.data.canWrite });
    return r === "ok" ? json({ channels: await adminChannels() }) : json({ error: "Takový kanál na serveru není." }, 404);
  });
}
