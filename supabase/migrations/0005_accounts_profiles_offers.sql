-- Umělci přihlášení VeVit účtem (vevit.cz SSO), jejich profily a nabídky.
-- Všechny tabulky čte a zapisuje jen server přes service role: RLS je zapnuté
-- a bez politik, anon/authenticated nemají žádná práva. Přihlášení neřeší
-- Supabase Auth, ale VeVit účet, proto klíčem je ID účtu z vevit.cz (text).

-- Jednorázovost SSO ticketů: nonce lze zapsat jen jednou.
create table if not exists public.sso_used_tickets (
  nonce      text primary key,
  expires_at timestamptz not null
);

-- Přihláška = profil umělce. Jeden řádek na VeVit účet.
create table if not exists public.artist_profiles (
  vevit_user_id  text primary key,
  status         text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  -- Nick veřejného portfolia (např. 'art3mis'). Vyplní tým po přijetí; podle něj se párují nabídky.
  public_nick    text unique,
  email          text not null,
  data           jsonb not null,
  files          jsonb not null default '[]'::jsonb,
  application_id uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Nabídky pro umělce: formulář pro firmy s vybraným umělcem a dotazy z portfolia.
create table if not exists public.artist_offers (
  id            uuid primary key default gen_random_uuid(),
  artist_nick   text not null,
  source        text not null check (source in ('partner', 'portfolio')),
  company       text,
  contact_name  text not null,
  contact_email text not null,
  phone         text,
  collab_type   text,
  message       text not null,
  created_at    timestamptz not null default now()
);
create index if not exists artist_offers_nick_idx on public.artist_offers (artist_nick, created_at desc);

alter table public.sso_used_tickets enable row level security;
alter table public.artist_profiles  enable row level security;
alter table public.artist_offers    enable row level security;

revoke all on public.sso_used_tickets from anon, authenticated;
revoke all on public.artist_profiles  from anon, authenticated;
revoke all on public.artist_offers    from anon, authenticated;
