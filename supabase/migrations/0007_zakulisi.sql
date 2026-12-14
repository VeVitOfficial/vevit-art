-- Zákulisí: návody (píše tým) a tipy (posílají umělci, tým schvaluje).
-- Čte a zapisuje jen server přes service role: RLS zapnuté bez politik,
-- anon/authenticated bez práv. Přístup (rank artist) ověřuje server vevit.art u vevit.cz.

create table if not exists public.portal_guides (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title          text not null check (char_length(title) between 1 and 140),
  summary        text not null check (char_length(summary) between 1 and 300),
  body           text not null check (char_length(body) <= 40000),
  topic          text not null check (topic in ('ochrana', 'portfolio', 'site', 'ceny', 'spoluprace', 'zacatky')),
  -- Prázdné pole = všechny obory.
  disciplines    text[] not null default '{}',
  author_label   text not null default 'Tým VeVit Art' check (char_length(author_label) between 1 and 80),
  -- 1–3 = sekce „Začněte tady“ v tomto pořadí.
  featured_rank  smallint check (featured_rank between 1 and 3),
  status         text not null default 'draft' check (status in ('draft', 'published')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  published_at   timestamptz
);
create index if not exists portal_guides_status_idx on public.portal_guides (status, topic);

create table if not exists public.portal_tips (
  id           uuid primary key default gen_random_uuid(),
  author_uid   text not null,
  author_name  text not null check (char_length(author_name) between 1 and 120),
  -- Obor z přihlášky nebo 'all'.
  discipline   text not null,
  topic        text not null check (topic in ('ochrana', 'portfolio', 'site', 'ceny', 'spoluprace', 'zacatky')),
  body         text not null check (char_length(body) between 1 and 400),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'hidden')),
  created_at   timestamptz not null default now(),
  reviewed_at  timestamptz,
  reviewed_by  text
);
create index if not exists portal_tips_status_idx on public.portal_tips (status, created_at desc);
create index if not exists portal_tips_author_idx on public.portal_tips (author_uid, created_at desc);

create or replace function public.portal_guides_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists portal_guides_touch on public.portal_guides;
create trigger portal_guides_touch before update on public.portal_guides
  for each row execute function public.portal_guides_touch();

alter table public.portal_guides enable row level security;
alter table public.portal_tips   enable row level security;

revoke all on public.portal_guides from anon, authenticated;
revoke all on public.portal_tips   from anon, authenticated;
revoke all on function public.portal_guides_touch() from public, anon, authenticated;
