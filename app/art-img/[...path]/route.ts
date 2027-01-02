// app/art-img/[...path]/route.ts: jediná cesta, kudy se dostanou soubory děl ven.
// Díla leží v SOUKROMÉM bucketu Supabase Storage "art" (zpracovaná přes lib/process-artwork.ts,
// nahrává je scripts/publish-art.mjs). Obrázek se vydá jen když:
//   1) má platný podpis a nevypršel (lib/art-token.ts),
//   2) ho načítá prohlížeč jako obrázek na stránce vevit.art
//      (ne přímé otevření URL, ne cizí web, ne skript), nebo umělec přihlášený v aplikaci pro Android.
//
// Proměnné prostředí: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ART_TOKEN_SECRET

import { bearerToken } from "@/lib/app-login";
import { verifyArtToken } from "@/lib/art-token";
import { ART_BUCKET, isValidArtPath } from "@/lib/art-path";
import { requireArtist } from "@/lib/studio/server/access";
import { supabaseAdmin } from "@/lib/supabase/admin";

const AI_POLICY_URL = "https://vevit.art/ai-policy";

function deny(status = 403) {
  return new Response(null, { status, headers: { "cache-control": "no-store" } });
}

/** Je to <img>/CSS obrázek načtený ze stránky vevit.art? */
function isEmbeddedOnOurSite(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  const dest = req.headers.get("sec-fetch-dest");

  if (site !== null) {
    // Moderní prohlížeče posílají Sec-Fetch-* vždy.
    return (site === "same-origin" || site === "same-site") && dest === "image";
  }
  // Starší prohlížeče: aspoň kontrola Refereru (musí být ze stejného hostitele).
  const referer = req.headers.get("referer");
  if (!referer) return false;
  try {
    return new URL(referer).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

/** Aplikace pro Android není prohlížeč a Sec-Fetch neposílá: prokáže se tokenem umělce. */
const isArtistInApp = async (req: Request) => bearerToken(req.headers.get("authorization")) !== null && (await requireArtist(req)).ok;

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const storagePath = path.join("/");

  if (!isValidArtPath(storagePath)) return deny(400);

  const url = new URL(req.url);
  if (!verifyArtToken(storagePath, url.searchParams.get("e"), url.searchParams.get("s"))) {
    return deny(); // vypršelý nebo podvržený odkaz
  }
  if (!isEmbeddedOnOurSite(req) && !(await isArtistInApp(req))) {
    return deny(); // přímé otevření, cizí web nebo skript
  }

  const { data, error } = await supabaseAdmin().storage.from(ART_BUCKET).download(storagePath);
  if (error || !data) return deny(404);

  return new Response(data.stream(), {
    headers: {
      "content-type": data.type || "image/webp",
      "cache-control": "private, max-age=600",
      "content-disposition": "inline",
      "cross-origin-resource-policy": "same-origin",
      "x-robots-tag": "noai, noimageai, noindex",
      "tdm-reservation": "1",
      "tdm-policy": AI_POLICY_URL,
    },
  });
}
