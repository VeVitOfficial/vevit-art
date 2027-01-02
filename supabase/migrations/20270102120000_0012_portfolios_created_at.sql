-- Datum založení portfolia: hlavní stránka ukazuje dvě nejnovější (lib/portfolio/latest.ts).
alter table public.portfolios add column if not exists created_at timestamptz not null default now();
update public.portfolios set created_at = '2026-08-10' where nick = 'art3mis';
update public.portfolios set created_at = '2026-08-05' where nick = 'anelly';
