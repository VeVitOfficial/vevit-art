-- Soukromý bucket pro přihlášky „Stát se umělcem“ (nahrané soubory + application.json).
-- Bez RLS politik: zapisuje se jen přes podepsané upload URL vydané serverem
-- (service role) a čte jen server / tým přes podepsané odkazy nebo dashboard.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'applications',
  'applications',
  false,
  10485760, -- 10 MB
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf',
    'audio/mpeg', 'audio/wav', 'audio/x-wav',
    'application/json'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
