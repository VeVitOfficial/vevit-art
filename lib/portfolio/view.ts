// lib/portfolio/view.ts: co ukázat v úvodu a v menu portfolia, odvozené z obsahu.
// Tlačítka a položky menu, ke kterým chybí data, se vynechají (žádné prázdné odkazy).

import type { DesignKey, PortfolioContent } from "./content";

export type HeroAction = {
  label: string;
  href: string;
  kind: "primary" | "secondary" | "instagram" | "spotify";
  external: boolean;
};

export type NavItem = { label: string; href: string };

export function heroActions(c: PortfolioContent, design: DesignKey): HeroAction[] {
  const out: HeroAction[] = [];
  if (design === "art3mis") {
    const ig = c.links.find((l) => l.platform === "instagram");
    if (ig) out.push({ label: "Instagram", href: ig.url, kind: "instagram", external: true });
    if (c.gallery.length > 0) out.push({ label: "Prohlédnout galerii", href: "#galerie", kind: "secondary", external: false });
    return out;
  }
  if (c.release) {
    const r = c.release;
    out.push({ label: `Poslechnout ${r.title}`, href: r.spotifyUrl, kind: "spotify", external: true });
    out.push({ label: r.label ? `${r.title}, ${r.label}` : r.title, href: "#tvorba", kind: "secondary", external: false });
  }
  return out;
}

export function hasAbout(c: PortfolioContent): boolean {
  return Boolean(c.aboutHeading || c.aboutText || c.aboutHighlight || c.inspirations || c.aboutImage);
}

export function navItems(c: PortfolioContent, design: DesignKey): NavItem[] {
  const out: NavItem[] = [];
  if (design === "art3mis") {
    if (c.gallery.length > 0) out.push({ label: "Galerie", href: "#galerie" });
    if (hasAbout(c)) out.push({ label: "O mně", href: "#o-mne" });
    if (c.experiences.length > 0) out.push({ label: "Zkušenosti", href: "#zkusenosti" });
  } else {
    if (hasAbout(c)) out.push({ label: "O mně", href: "#o-mne" });
    if (c.release || c.links.length > 0) out.push({ label: "Tvorba", href: "#tvorba" });
    if (c.experiences.length > 0) out.push({ label: "Zkušenosti", href: "#live" });
  }
  out.push({ label: "Kontakt", href: "#kontakt" });
  return out;
}
