// Cesty k souborům děl v Supabase Storage. Sdílí je web (app/art-img, lib/art-token)
// i skript scripts/publish-art.mjs, proto bez importů.

/** Soukromý bucket se zpracovanými díly (1600 px, vodoznak, XMP). Ven jen přes /art-img. */
export const ART_BUCKET = "art";
/** Soukromý bucket s originály v plné kvalitě. Nikdy se neposílá ven. */
export const ART_ORIGINALS_BUCKET = "art-originals";

/** Cesta ve tvaru "autor/id.webp": malá písmena, čísla, "-", "_", "." a "/". */
export function isValidArtPath(path: string): boolean {
  return /^[a-z0-9_-]+(\/[a-z0-9_.-]+)+$/.test(path) && !path.includes("..");
}

/** "art3mis" + "uploads/IMG_5636.jpeg" → "art3mis/img_5636.webp" */
export function artPathFor(nick: string, fileName: string): string {
  const base = fileName.split("/").pop()!.replace(/\.[^.]+$/, "");
  return `${nick.toLowerCase()}/${base.toLowerCase().replace(/[^a-z0-9_-]+/g, "-")}.webp`;
}
