import { listPosts } from "@/lib/studio/server/discord";
import { discordRoute } from "@/lib/studio/server/discord-route";
import { json } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";

/** GET ?channel=…: příspěvky fóra. */
export function GET(request: Request) {
  return discordRoute(request, {}, async (a) => {
    const posts = await listPosts(new URL(request.url).searchParams.get("channel") ?? "", a.admin);
    return posts ? json({ posts }) : json({ error: "Fórum v aplikaci není." }, 404);
  });
}
