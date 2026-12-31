// lib/art-token.ts — podepsané, časově omezené odkazy na soubory děl.
// Proč: datové sady pro AI (např. LAION) ukládají seznamy URL a obrázky
// stahují později. Odkaz z vevit.art po pár minutách přestane fungovat,
// takže uložené URL jsou k ničemu.
//
// Potřebuje proměnnou prostředí ART_TOKEN_SECRET (min. 32 náhodných znaků):
//   openssl rand -base64 48
//   (uložit na Cloudflare jako Secret)

import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const WINDOW_SECONDS = 10 * 60; // odkaz platí 10–20 minut

function secret(): string {
  const s = process.env.ART_TOKEN_SECRET;
  if (!s || s.length < 32) throw new Error("ART_TOKEN_SECRET chybí nebo je moc krátký");
  return s;
}

function sign(path: string, exp: number): string {
  return createHmac("sha256", secret()).update(`${path}\n${exp}`).digest("base64url");
}

/**
 * Vrátí URL obrázku díla s podpisem, např.
 * artUrl("anna/drak-01.webp") -> "/art-img/anna/drak-01.webp?e=1765700400&s=..."
 * Expirace se zaokrouhluje na 10min okna, aby šlo HTML krátce cachovat.
 */
export function artUrl(storagePath: string): string {
  const now = Math.floor(Date.now() / 1000);
  const exp = (Math.floor(now / WINDOW_SECONDS) + 2) * WINDOW_SECONDS;
  const clean = storagePath.replace(/^\/+/, "");
  return `/art-img/${clean}?e=${exp}&s=${sign(clean, exp)}`;
}

export function verifyArtToken(storagePath: string, e: string | null, s: string | null): boolean {
  if (!e || !s) return false;
  const exp = Number(e);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = Buffer.from(sign(storagePath, exp));
  const given = Buffer.from(s);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
