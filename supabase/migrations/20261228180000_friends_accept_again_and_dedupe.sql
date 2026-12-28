-- Accepting an invite twice is fine, and a friend's deck is never listed twice.
--
-- 1. accept_invite: if the person accepting is already the one who accepted this invite (a second tap, or
--    the first answer got lost), or the friend entry is already connected to them (through another link),
--    it succeeds again and returns the same result instead of "already used".
-- 2. preview_invite: says 'accepted' when the link is already yours.
-- 3. Shortcuts: a hand-made friend's-deck shortcut that clearly matches a friend's real deck (same name,
--    and the same commander when both have one) is connected to that deck instead of getting a second
--    shortcut beside it. Pairs that already exist are merged: the hand-made one stays, so the games that
--    use it stay, and the extra copy goes. The same happens when a friend later matches a shortcut to a
--    deck that already has its own copy.

-- Two shortcuts of one friend are "the same deck" when their names match (ignoring case and spacing) and
-- their commanders match, or one of them has none.
create function private.same_shortcut(name_a text, commander_a text, name_b text, commander_b text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(name_a)) = lower(btrim(name_b))
    and (commander_a is null or commander_b is null or commander_a = commander_b)
$$;

-- Folds a shortcut made from a real deck into the hand-made one it duplicates: the games move over.
create function private.merge_shortcut(keep uuid, copy uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.game_seat set opponent_deck_id = keep where opponent_deck_id = copy;
  update public.opponent_deck k set linked_deck_id = c.linked_deck_id
  from public.opponent_deck c where k.id = keep and c.id = copy;
  delete from public.opponent_deck where id = copy;
end;
$$;

create or replace function private.refresh_shortcuts(owner uuid, friend uuid, account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  stamp text := private.now_text();
  pair record;
begin
  perform set_config('cluestone.server_write', 'on', true);

  -- A copy made from a real deck that duplicates a hand-made shortcut: keep the hand-made one.
  for pair in
    select distinct on (c.id) k.id as keep, c.id as copy
    from public.opponent_deck c
    join public.opponent_deck k
      on k.owner_id = owner and k.guest_profile_id = friend and k.linked_deck_id is null
     and private.same_shortcut(k.name, k.commander, c.name, c.commander)
    where c.owner_id = owner and c.guest_profile_id = friend and c.linked_deck_id is not null
    order by c.id, k.created_at
  loop
    perform private.merge_shortcut(pair.keep, pair.copy);
  end loop;

  -- Two shortcuts for the same real deck: keep the older one.
  for pair in
    select o.id as keep, d.id as copy
    from public.opponent_deck d
    join public.opponent_deck o
      on o.owner_id = d.owner_id and o.guest_profile_id = d.guest_profile_id and o.linked_deck_id = d.linked_deck_id
     and (o.created_at, o.id) < (d.created_at, d.id)
    where d.owner_id = owner and d.guest_profile_id = friend
      and not exists (
        select 1 from public.opponent_deck e
        where e.owner_id = o.owner_id and e.guest_profile_id = o.guest_profile_id and e.linked_deck_id = o.linked_deck_id
          and (e.created_at, e.id) < (o.created_at, o.id))
  loop
    perform private.merge_shortcut(pair.keep, pair.copy);
  end loop;

  -- A hand-made shortcut that matches a real deck with no shortcut yet becomes that deck's shortcut.
  update public.opponent_deck o set linked_deck_id = pick.deck
  from (
    select distinct on (w.deck) w.deck, c.id
    from private.shared_decks(account) w
    join public.opponent_deck c
      on c.owner_id = owner and c.guest_profile_id = friend and c.linked_deck_id is null
     and private.same_shortcut(c.name, c.commander, w.name, w.commander)
    where not exists (
      select 1 from public.opponent_deck x where x.owner_id = owner and x.guest_profile_id = friend and x.linked_deck_id = w.deck
    )
    order by w.deck, c.created_at
  ) pick
  where o.id = pick.id;

  update public.opponent_deck o
  set name = w.name, commander = w.commander, partner_commander = w.partner, artwork = w.artwork, bracket_level = w.bracket, updated_at = stamp
  from private.shared_decks(account) w
  where o.owner_id = owner and o.guest_profile_id = friend and o.linked_deck_id = w.deck
    and (o.name, o.commander, o.partner_commander, o.artwork, o.bracket_level)
        is distinct from (w.name, w.commander, w.partner, w.artwork, w.bracket);

  insert into public.opponent_deck (id, owner_id, guest_profile_id, name, commander, partner_commander, bracket_level, artwork, linked_deck_id, created_at, updated_at)
  select gen_random_uuid(), owner, friend, w.name, w.commander, w.partner, w.bracket, w.artwork, w.deck, stamp, stamp
  from private.shared_decks(account) w
  where not exists (select 1 from public.opponent_deck o where o.owner_id = owner and o.guest_profile_id = friend and o.linked_deck_id = w.deck);

  perform set_config('cluestone.server_write', 'off', true);
end;
$$;

-- Matching a shortcut to one of your decks, when your friend's account already has a copy of that deck.
create or replace function public.link_opponent_deck(shortcut uuid, target_deck uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  copy record;
begin
  if not exists (
    select 1 from public.opponent_deck o join public.profile p on p.id = o.guest_profile_id
    where o.id = link_opponent_deck.shortcut and p.linked_account_id = me
  ) then
    raise exception 'That shortcut is not yours to match.' using errcode = '42501';
  end if;
  if target_deck is not null and not exists (select 1 from public.deck d where d.id = target_deck and d.owner_id = me) then
    raise exception 'That deck is not on your account.' using errcode = '42501';
  end if;
  perform set_config('cluestone.server_write', 'on', true);
  -- A copy already made from this deck: fold it into the shortcut being matched.
  if target_deck is not null then
    for copy in
      select c.id from public.opponent_deck c, public.opponent_deck s
      where s.id = link_opponent_deck.shortcut and c.id <> s.id and c.owner_id = s.owner_id
        and c.guest_profile_id = s.guest_profile_id and c.linked_deck_id = target_deck
    loop
      perform private.merge_shortcut(link_opponent_deck.shortcut, copy.id);
    end loop;
  end if;
  update public.opponent_deck set linked_deck_id = target_deck, updated_at = private.now_text() where id = link_opponent_deck.shortcut;
  perform set_config('cluestone.server_write', 'off', true);
end;
$$;

create or replace function public.accept_invite(token text, existing_friend uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  inv public.invite;
  inviter_name text;
  mine uuid;
  stamp text := private.now_text();
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select * into inv from public.invite where token_hash = private.invite_hash(token) for update;
  if not found then raise exception 'invite_unknown' using errcode = 'P0001'; end if;
  select left(display_name, 32) into inviter_name from public.profile where owner_id = inv.inviter_id and kind = 'account';
  inviter_name := coalesce(inviter_name, 'Friend');

  -- Already done by this person (a second tap, a lost answer, or another link for the same friend).
  if inv.accepted_by = me or exists (select 1 from public.profile where id = inv.profile_id and linked_account_id = me) then
    select id into mine from public.profile where owner_id = me and linked_account_id = inv.inviter_id;
    if inv.accepted_at is null then
      update public.invite set accepted_by = me, accepted_at = now() where id = inv.id;
    end if;
    return jsonb_build_object('inviter_name', inviter_name, 'inviter_friend_id', inv.profile_id, 'my_friend_id', mine);
  end if;

  if inv.accepted_at is not null then raise exception 'invite_used' using errcode = 'P0001'; end if;
  if inv.expires_at < now() then raise exception 'invite_expired' using errcode = 'P0001'; end if;
  if inv.inviter_id = me then raise exception 'invite_own' using errcode = 'P0001'; end if;
  if exists (select 1 from public.profile where owner_id = inv.inviter_id and linked_account_id = me) then
    raise exception 'invite_already_friends' using errcode = 'P0001';
  end if;

  perform set_config('cluestone.server_write', 'on', true);

  update public.profile set linked_account_id = me, updated_at = stamp where id = inv.profile_id and linked_account_id is null;
  if not found then raise exception 'invite_used' using errcode = 'P0001'; end if;

  -- The inviter, as a friend in the accepting account.
  if existing_friend is not null then
    update public.profile set linked_account_id = inv.inviter_id, updated_at = stamp
    where id = existing_friend and owner_id = me and kind = 'guest' and linked_account_id is null
    returning id into mine;
    if mine is null then raise exception 'That friend can not be connected.' using errcode = 'P0001'; end if;
  else
    select id into mine from public.profile where owner_id = me and linked_account_id = inv.inviter_id;
    if mine is null then
      insert into public.profile (id, owner_id, kind, display_name, linked_account_id, created_at, updated_at)
      values (gen_random_uuid(), me, 'guest', inviter_name, inv.inviter_id, stamp, stamp)
      returning id into mine;
    end if;
  end if;
  perform private.refresh_shortcuts(me, mine, inv.inviter_id);
  -- The inviter's friend entry gets the accepter's decks too, so hand-made shortcuts are matched from both sides.
  perform private.refresh_shortcuts(inv.inviter_id, inv.profile_id, me);

  update public.invite set accepted_by = me, accepted_at = now() where id = inv.id;
  perform set_config('cluestone.server_write', 'off', true);
  return jsonb_build_object('inviter_name', inviter_name, 'inviter_friend_id', inv.profile_id, 'my_friend_id', mine);
end;
$$;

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
  select case
      when (select auth.uid()) is not null and (accepted_by = (select auth.uid()) or friend_link = (select auth.uid())) then 'accepted'
      when accepted_at is not null or friend_link is not null then 'used'
      when expires_at < now() then 'expired'
      else 'ok' end,
    coalesce(inviter_name, 'Someone'), friend_name, games
  from found
  union all
  select 'unknown', null, null, null where not exists (select 1 from found);
$$;

revoke all on function public.accept_invite(text, uuid), public.preview_invite(text), public.link_opponent_deck(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_invite(text, uuid), public.link_opponent_deck(uuid, uuid) to authenticated;
grant execute on function public.preview_invite(text) to anon, authenticated;
revoke all on function private.same_shortcut(text, text, text, text), private.merge_shortcut(uuid, uuid) from public;
