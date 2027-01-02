import { guarded, requireArtist } from "@/lib/studio/server/access";
import { backstage } from "@/lib/studio/server/backstage";
import { json } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";

/** GET: celé Zákulisí i s texty návodů, aby je aplikace pro Android mohla číst i bez internetu. */
export function GET(request: Request) {
  return guarded("guides", async () => {
    const a = await requireArtist(request);
    return a.ok ? json(await backstage(a.access.user.uid, a.access.admin)) : a.response;
  });
}
