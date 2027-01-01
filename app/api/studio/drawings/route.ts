import { guarded, requireArtist } from "@/lib/studio/server/access";
import { listDrawings } from "@/lib/studio/server/drawings";
import { json } from "@/lib/zakulisi/api";

export const dynamic = "force-dynamic";

/** GET /api/studio/drawings: kresby uložené v účtu přihlášeného umělce. */
export function GET(request: Request) {
  return guarded("drawings", async () => {
    const a = await requireArtist(request);
    if (!a.ok) return a.response;
    return json({ drawings: await listDrawings(a.access.user.uid) });
  });
}
