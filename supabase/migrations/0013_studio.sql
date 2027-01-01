-- VeVit Studio (vevit.art/studio): kresby umělců v účtu, uložené návody a propojení s Discordem.
-- Jen přidává nové tabulky a jeden bucket, na stávajících datech nic nemění.
-- Čte a zapisuje jen server přes service role: RLS zapnuté, bez politik (stejně jako 0005, 0007, 0009).

-- Kresby. Samotná kresba je soubor v bucketu studio-drawings, tady jen údaje pro seznam.
-- rev hlídá souběh: uloží se jen ten, kdo vychází z poslední verze.
create table if not exists public.studio_drawings (
  id         uuid primary key,
  owner_uid  text not null,
  title      text not null check (char_length(title) between 1 and 120),
  rev        integer not null default 1 check (rev > 0),
  path       text not null,
  thumb      text check (char_length(thumb) <= 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studio_drawings_owner_idx on public.studio_drawings (owner_uid, updated_at desc);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-drawings', 'studio-drawings', false, 26214400, array['application/gzip']) -- 25 MB
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Zákulisí v aplikaci: které návody si umělec uložil a které už četl.
create table if not exists public.studio_guide_marks (
  uid      text not null,
  guide_id uuid not null references public.portal_guides (id) on delete cascade,
  saved    boolean not null default false,
  read_at  timestamptz,
  primary key (uid, guide_id)
);
create index if not exists studio_guide_marks_guide_idx on public.studio_guide_marks (guide_id);

-- Kanály Discordu, které správa pustila do aplikace. Token webhooku je tajný (dovoluje psát do kanálu).
create table if not exists public.studio_discord_channels (
  channel_id    text primary key check (channel_id ~ '^[0-9]{15,22}$'),
  name          text not null,
  position      integer not null default 0,
  can_write     boolean not null default true,
  webhook_id    text,
  webhook_token text,
  created_at    timestamptz not null default now()
);

-- Kdo z aplikace co napsal: mazání vlastních zpráv, omezení spamu a dohledání pro moderátory.
create table if not exists public.studio_discord_posts (
  message_id  text primary key,
  channel_id  text not null,
  author_uid  text not null,
  author_name text not null,
  created_at  timestamptz not null default now()
);
create index if not exists studio_discord_posts_author_idx on public.studio_discord_posts (author_uid, created_at desc);

-- Reakce z aplikace posílá jeden bot; tady je, kdo z umělců ji opravdu dal.
create table if not exists public.studio_discord_reactions (
  message_id text not null,
  emoji      text not null check (char_length(emoji) <= 64),
  uid        text not null,
  created_at timestamptz not null default now(),
  primary key (message_id, emoji, uid)
);

alter table public.studio_drawings          enable row level security;
alter table public.studio_guide_marks       enable row level security;
alter table public.studio_discord_channels  enable row level security;
alter table public.studio_discord_posts     enable row level security;
alter table public.studio_discord_reactions enable row level security;

revoke all on public.studio_drawings          from anon, authenticated;
revoke all on public.studio_guide_marks       from anon, authenticated;
revoke all on public.studio_discord_channels  from anon, authenticated;
revoke all on public.studio_discord_posts     from anon, authenticated;
revoke all on public.studio_discord_reactions from anon, authenticated;
