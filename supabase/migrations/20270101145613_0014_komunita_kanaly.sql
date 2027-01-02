-- Komunita v Ateliéru ukazuje všechny kanály Discordu sama. Tabulka kanálů teď drží jen webhook a výjimky od správy:
-- null = platí to, co je nastavené na Discordu, true/false = rozhodla správa.
alter table public.studio_discord_channels alter column can_write drop default;
alter table public.studio_discord_channels alter column can_write drop not null;

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'studio_discord_channels' and column_name = 'visible') then
    return; -- převod proběhne jen jednou, podruhé by zveřejnil i soukromé kanály
  end if;
  alter table public.studio_discord_channels add column visible boolean;
  -- Dosud zapnuté kanály správa vybrala ručně, zůstanou viditelné. Psaní bylo jen předvyplněné, převezme se z Discordu.
  update public.studio_discord_channels set visible = true, can_write = null;
end $$;
