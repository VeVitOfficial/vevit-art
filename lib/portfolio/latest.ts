// Výběr nejnovějších portfolií pro hlavní stránku. Bez importů, aby šel testovat (node --test).

type Row = { nick: string; created_at?: string | null; updated_at: string };

/**
 * Stáří portfolia: created_at, jinak datum vstupu známého umělce ("dd.mm.rrrr"), jinak updated_at.
 * ponytail: dokud tabulka nemá created_at (migrace 0012), řadí se nová portfolia podle poslední úpravy.
 */
export function latestPortfolios<T extends Row>(rows: T[], joinDates: Record<string, string>, count: number): T[] {
  const age = (r: Row) =>
    Date.parse(r.created_at || joinDates[r.nick]?.split(".").reverse().join("-") || r.updated_at);
  return rows.slice().sort((a, b) => age(b) - age(a)).slice(0, count);
}
