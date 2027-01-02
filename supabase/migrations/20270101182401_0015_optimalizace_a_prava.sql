-- Optimalizace podle Supabase advisors (1. 1. 2027). Web čte databázi jen service role klíčem,
-- veřejný klíč slouží jen k nahrání příloh přes podepsanou adresu (Storage).

-- auth.uid() se vyhodnotí jednou za dotaz, ne pro každý řádek.
alter policy artists_insert_own on public.artists with check (user_id = (select auth.uid()));
alter policy artists_update_own on public.artists using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy artists_delete_own on public.artists using (user_id = (select auth.uid()));

-- Klientské role nic nezapisují.
revoke insert, update, delete, truncate, references, trigger
  on public.artists, public.social_links, public.portfolio_samples, public.experiences,
     public.collaborations, public.awards, public.education
  from public, anon, authenticated;
