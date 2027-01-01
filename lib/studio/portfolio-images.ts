// Obrázky v obsahu portfolia. Čistá funkce bez importů za běhu (testovaná).
import type { PortfolioContent } from "../portfolio/content.ts";

/** Cesty všech obrázků, které portfolio používá. */
export const imagePaths = (c: PortfolioContent): string[] =>
  [c.heroImage, c.aboutImage, c.bandImage, ...c.gallery].flatMap((i) => (i ? [i.path] : []));

/** Obrázky, které po uložení už nikde nejsou a mohou se smazat z úložiště. */
export function removedImages(before: PortfolioContent, after: PortfolioContent): string[] {
  const kept = new Set(imagePaths(after));
  return [...new Set(imagePaths(before))].filter((p) => !kept.has(p));
}
