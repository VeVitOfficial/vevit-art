import { DISCORD_URL } from "@/lib/apply";
import { createAppToken, getSession } from "@/lib/auth";
import { guarded, requireArtist } from "@/lib/studio/server/access";
import { artistNameFor } from "@/lib/zakulisi/access";
import { json } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";

/** GET: kdo je v aplikaci pro Android přihlášený, a obnovený token na dalších 7 dní. */
export function GET(request: Request) {
  return guarded("me", async () => {
    const a = await requireArtist(request);
    if (!a.ok) return a.response;
    const { user, admin } = a.access;
    const since = (await getSession())?.app;
    return json({ uid: user.uid, artist: await artistNameFor(user), admin, discord: DISCORD_URL, token: since === undefined ? null : createAppToken(user, since) });
  });
}
