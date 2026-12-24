import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { artistsData } from "@/lib/artists";
import { latestPortfolios } from "./latest";
import { isDesignKey, parsePortfolioContent, type DesignKey, type PortfolioContent } from "./content";

// Načtení portfolia pro stránku /portfolios/<nick>. Obsah projde validací v režimu "lenient":
// co v databázi neodpovídá schématu, se vynechá a stránka se vykreslí ze zbytku.

export type Portfolio = { nick: string; design: DesignKey; protected: boolean; content: PortfolioContent };

const NICK = /^[a-z0-9_-]{1,40}$/;

export async function getPortfolio(nick: string): Promise<Portfolio | null> {
  if (!NICK.test(nick)) return null;
  const { data, error } = await supabaseAdmin()
    .from("portfolios")
    .select("nick, design, protected, content")
    .eq("nick", nick)
    .maybeSingle();
  if (error) throw new Error(`portfolio ${nick}: ${error.message}`);
  if (!data || !isDesignKey(data.design)) return null;
  const parsed = parsePortfolioContent(data.content, data.nick, "lenient");
  if (!parsed.ok) return null;
  return { nick: data.nick, design: data.design, protected: data.protected !== false, content: parsed.content };
}

/** Nejnovější portfolia pro hlavní stránku. Při chybě databáze vrátí prázdný seznam, stránka nespadne. */
export async function listLatestPortfolios(count: number): Promise<Portfolio[]> {
  // ponytail: načte všechna portfolia a řadí tady; po migraci 0012 a při stovkách řádků řadit v dotazu.
  const { data, error } = await supabaseAdmin().from("portfolios").select("*");
  if (error) {
    console.error("[portfolios] latest", error.message);
    return [];
  }
  const valid = data.flatMap((row) => {
    if (!isDesignKey(row.design)) return [];
    const parsed = parsePortfolioContent(row.content, row.nick, "lenient");
    return parsed.ok ? [{ ...row, design: row.design, content: parsed.content }] : [];
  });
  const joinDates = Object.fromEntries(artistsData.map((a) => [a.nick, a.joinDate]));
  return latestPortfolios(valid, joinDates, count);
}
