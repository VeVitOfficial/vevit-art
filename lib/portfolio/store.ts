import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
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
