-- Zabrání přímému volání SECURITY DEFINER funkcí přes PostgREST RPC.
-- RLS policy a triggery funkce nadále používají (volají se interně).
revoke execute on function public.artist_owned_by_current_user(uuid) from anon, authenticated;
revoke execute on function public.handle_new_user() from anon, authenticated;
