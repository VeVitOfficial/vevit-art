import { z } from "zod";
import { SNOWFLAKE, isReaction } from "@/lib/studio/discord-format";
import { react } from "@/lib/studio/server/discord";
import { discordRoute } from "@/lib/studio/server/discord-route";
import { json, readJson } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";
const input = z.object({
  channel: z.string().regex(SNOWFLAKE), message: z.string().regex(SNOWFLAKE), emoji: z.string().refine(isReaction), on: z.boolean(),
});

/** PUT: dá nebo odebere reakci. */
export function PUT(request: Request) {
  return discordRoute(request, {}, async (a) => {
    const body = input.safeParse(await readJson(request));
    if (!body.success) return json({ error: "Neplatná reakce." }, 422);
    return (await react({ uid: a.user.uid, admin: a.admin }, body.data)) === "ok" ? json({ ok: true }) : json({ error: "Kanál v aplikaci není." }, 404);
  });
}
