// Čisté pomocné funkce Zákulisí (bez importů, testované přes `npm test`).

/** Adresy, které patří stránkám Zákulisí, ne návodům. */
export const RESERVED_SLUGS: readonly string[] = ["pridat-tip", "sprava"];

const SLUG_MAX = 80;

/** „Jak chránit tvorbu před AI!“ → „jak-chranit-tvorbu-pred-ai“ (max 80 znaků). */
export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, "");
}

/** Odhad času čtení: 200 slov za minutu, nejméně 1 minuta. */
export function readingMinutes(markdown: string): number {
  const words = markdown.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/** Nadpisy druhé úrovně (`## …`) pro obsah návodu; id se shoduje s kotvou v textu. */
export function headingsOf(markdown: string): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = [];
  for (const line of markdown.split("\n")) {
    const m = /^##(?!#)\s+(.+?)\s*$/.exec(line);
    if (m) out.push({ id: slugify(m[1]), text: m[1] });
  }
  return out;
}

/** Odpověď vevit.cz /account/api/art-access; cokoli jiného než dvě booleovské hodnoty = null. */
export function parseAccess(json: unknown): { artist: boolean; admin: boolean } | null {
  if (typeof json !== "object" || json === null) return null;
  const { artist, admin } = json as Record<string, unknown>;
  if (typeof artist !== "boolean" || typeof admin !== "boolean") return null;
  return { artist, admin };
}
