// Krátký odkaz na portfolio vevit.art/<nick>: umělci ho mají jako odkaz na svém uměleckém profilu
// (Instagram, TikTok, Spotify…). Obsluhuje ho app/(web)/[nick]/page.tsx.

/** Veřejná adresa portfolia, kterou si umělec dává na svůj umělecký profil. */
export function portfolioShortUrl(nick: string): string {
  return `https://vevit.art/${nick}`;
}

/**
 * Kam krátký odkaz přesměruje: umělec s kartou na hlavní stránce se otevře v okně jako dosud,
 * jinak samotné portfolio. `null` = nic takového není (404).
 */
export function shortLinkTarget(nick: string, opts: { onHomepage: boolean; hasPortfolio: boolean }): string | null {
  if (opts.onHomepage) return `/?open=${nick}`;
  if (opts.hasPortfolio) return `/portfolios/${nick}`;
  return null;
}
