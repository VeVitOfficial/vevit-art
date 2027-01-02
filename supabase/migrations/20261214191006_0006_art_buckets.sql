-- Soukromé buckety pro díla (ochrana proti AI, viz app/art-img a scripts/publish-art.mjs).
--   art            zpracovaná díla (max. 1600 px, vodoznak, XMP se zákazem vytěžování).
--                  Ven jen přes podepsané /art-img/... na vevit.art, nikdy přes veřejnou URL Supabase.
--   art-originals  originály v plné kvalitě, nikdy se neposílají ven.
-- Bez RLS politik: číst i zapisovat smí jen server (service role).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'art',
    'art',
    false,
    5242880, -- 5 MB
    array['image/webp']
  ),
  (
    'art-originals',
    'art-originals',
    false,
    52428800, -- 50 MB
    array['image/jpeg', 'image/png', 'image/webp', 'image/tiff', 'image/gif', 'image/avif', 'image/heic']
  )
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
