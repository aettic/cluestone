-- Making a new invite link no longer cancels one that was already sent.
--
-- Before, create_invite deleted the friend's earlier unused links. Anything that made the app ask for a
-- link twice (the dialog opening twice, a tab coming back into focus) silently killed the link that had
-- just been copied, and the friend saw "This invite link isn't valid". Now earlier links keep working
-- until they expire or the friend accepts one: accepting links the friend entry, so every other link for
-- it then reads as already used. Expired links are cleaned up, and at most 5 unused links are kept per
-- friend (the newest).

create or replace function public.create_invite(friend uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.profile where id = friend and owner_id = me and kind = 'guest' and linked_account_id is null
  ) then
    raise exception 'That friend is not on your account, or is already connected.' using errcode = 'P0001';
  end if;
  delete from public.invite
  where profile_id = friend and accepted_at is null
    and (expires_at < now()
      or id not in (
        select i.id from public.invite i
        where i.profile_id = friend and i.accepted_at is null and i.expires_at >= now()
        order by i.created_at desc limit 4
      ));
  insert into public.invite (inviter_id, profile_id, token_hash, expires_at)
  values (me, friend, private.invite_hash(token), now() + interval '7 days');
  return token;
end;
$$;

-- A link whose friend entry was connected through another link reads as used.
create or replace function public.preview_invite(token text)
returns table (status text, inviter_name text, friend_name text, games integer)
language sql
security definer
set search_path = ''
as $$
  with found as (
    select i.*, (select p.display_name from public.profile p where p.owner_id = i.inviter_id and p.kind = 'account') as inviter_name,
      f.display_name as friend_name, f.linked_account_id as friend_link,
      (select count(distinct s.game_id)::integer from public.game_seat s where s.profile_id = i.profile_id) as games
    from public.invite i join public.profile f on f.id = i.profile_id
    where i.token_hash = private.invite_hash(token)
  )
  select case when accepted_at is not null or friend_link is not null then 'used' when expires_at < now() then 'expired' else 'ok' end,
    coalesce(inviter_name, 'Someone'), friend_name, games
  from found
  union all
  select 'unknown', null, null, null where not exists (select 1 from found);
$$;

revoke all on function public.create_invite(uuid), public.preview_invite(text) from public, anon, authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.preview_invite(text) to anon, authenticated;
