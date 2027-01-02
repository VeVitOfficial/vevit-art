-- Portfolia umělců: obsah stránek /portfolios/<nick> v jednom jsonb.
-- Strukturu a limity hlídá aplikace (lib/portfolio/content.ts, kopie ve vevit-web-app).
-- Čte a zapisuje jen server přes service role: RLS zapnuté, bez politik.
--   design    = který vzhled stránka používá (přidává tým)
--   protected = true → nahrané obrázky dostanou vodoznak (nastavuje tým)

create table if not exists public.portfolios (
  nick       text primary key check (nick ~ '^[a-z0-9_-]{1,40}$'),
  design     text not null check (design in ('art3mis', 'anelly')),
  protected  boolean not null default true,
  content    jsonb not null check (jsonb_typeof(content) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.portfolios enable row level security;
revoke all on public.portfolios from anon, authenticated;
