-- Deleting an account (docs/accounts-and-sync-plan.md, "Signing out and deleting
-- the account").
--
-- The delete-account Edge Function removes the sign-in (a row in auth.users).
-- Every row the account owns goes with it through the foreign keys' "on delete
-- cascade". Games have no owner, so this trigger tidies them up first:
--
-- * Games nobody else still has are deleted, with their seats and snapshots.
-- * Games another member still has are kept, as decided by Taylor (2026-12-14):
--   the deleted player's seat keeps their name as plain text and their deck's
--   name, commander and art. Those seats point at rows the deleted account owned,
--   which are about to go, so each one is handed over to the account that now
--   looks after the game (the game's recorder, or the longest-standing remaining
--   member if the recorder is the one leaving):
--     - the player becomes a guest profile of that account, with the same name
--       and icon (or, if the player was that account's own linked friend, the
--       seat goes back to that account's own profile);
--     - their deck becomes a friend's-deck shortcut (opponent_deck) with the deck's
--       name, first commander and art, never its card list;
--     - a friend's-deck shortcut they had made is copied the same way.
--
-- It runs before the delete, whoever does it (the Edge Function, or a delete in
-- the Supabase dashboard), and with no signed-in account, so the guards in the
-- earlier migrations let the server's changes through.

-- What a deletion has handed over so far: for the account being deleted, the
-- original row, the account taking it (and for a deck, its guest) -> the new row.
-- Rows live only while the deletion runs.
create table private.account_handover (
  account uuid not null,
  old_id uuid not null,
  heir uuid not null,
  -- For a deck: the guest it now belongs to (the same deck can go to two guests).
  guest uuid,
  new_id uuid not null,
  unique nulls not distinct (account, old_id, heir, guest)
);
revoke all on private.account_handover from public;

-- A friend's-deck shortcut for the account taking over, made from a deck of the
-- leaving account (name, first commander and art; never the card list) or copied
-- from one of its shortcuts. Made once per original, account and guest.
create function private.hand_over_deck(gone uuid, revision uuid, shortcut uuid, taker uuid, guest uuid, stamp text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  original uuid := coalesce(revision, shortcut);
  made uuid;
begin
  select new_id into made from private.account_handover h where h.account = gone and h.old_id = original and h.heir = taker and h.guest = hand_over_deck.guest;
  if made is not null then
    return made;
  end if;
  made := gen_random_uuid();
  if revision is not null then
    insert into public.opponent_deck (id, owner_id, guest_profile_id, name, commander, bracket_level, artwork, created_at, updated_at)
    select made, taker, guest, d.name,
           (select e.printing_id from public.deck_entry e
            where e.revision_id = r.id and e.commander order by e.id limit 1),
           d.bracket_level, d.artwork, stamp, stamp
    from public.deck_revision r
    join public.deck d on d.id = r.deck_id
    where r.id = revision;
  else
    insert into public.opponent_deck (id, owner_id, guest_profile_id, name, commander, bracket_level, artwork, created_at, updated_at)
    select made, taker, guest, o.name, o.commander, o.bracket_level, o.artwork, stamp, stamp
    from public.opponent_deck o
    where o.id = shortcut;
  end if;
  insert into private.account_handover (account, old_id, heir, guest, new_id) values (gone, original, taker, guest, made);
  return made;
end;
$$;

create function private.on_account_deleting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  gone uuid := old.id;
  stamp text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  kept record;
  seat record;
  taker uuid;
  player uuid;
  own_profile boolean;
  revision uuid;
  shortcut uuid;
begin
  -- Games nobody else still has.
  delete from public.game g
  where g.id in (select m.game_id from public.game_member m where m.user_id = gone)
    and not exists (
      select 1 from public.game_member m
      where m.game_id = g.id and m.user_id <> gone and m.left_at is null
    );


  -- Games someone else still has.
  for kept in
    select g.id, g.created_by
    from public.game g
    where g.id in (select m.game_id from public.game_member m where m.user_id = gone)
  loop
    taker := kept.created_by;
    if taker is null or taker = gone then
      select m.user_id into taker
      from public.game_member m
      where m.game_id = kept.id and m.user_id <> gone and m.left_at is null
      order by m.joined_at, m.user_id
      limit 1;
      update public.game set created_by = taker where id = kept.id;
    end if;

    for seat in
      select s.id, s.profile_id, s.deck_revision_id, s.opponent_deck_id,
             p.owner_id as player_owner, p.display_name, p.profile_icon, p.linked_account_id,
             r.owner_id as revision_owner, o.owner_id as shortcut_owner
      from public.game_seat s
      join public.profile p on p.id = s.profile_id
      left join public.deck_revision r on r.id = s.deck_revision_id
      left join public.opponent_deck o on o.id = s.opponent_deck_id
      where s.game_id = kept.id
        and (p.owner_id = gone or r.owner_id = gone or o.owner_id = gone)
    loop
      player := seat.profile_id;
      own_profile := false;
      if seat.player_owner = gone then
        -- A friend of the leaving account who has their own account goes back to
        -- that account's own profile; anyone else becomes a guest of the taker.
        player := null;
        if seat.linked_account_id is not null and seat.linked_account_id <> gone then
          select id into player from public.profile where kind = 'account' and account_id = seat.linked_account_id;
          own_profile := player is not null;
        end if;
        if player is null then
          select new_id into player from private.account_handover h where h.account = gone and h.old_id = seat.profile_id and h.heir = taker and h.guest is null;
        end if;
        if player is null then
          player := gen_random_uuid();
          insert into public.profile (id, owner_id, kind, display_name, profile_icon, created_at, updated_at)
          values (player, taker, 'guest', seat.display_name, seat.profile_icon, stamp, stamp);
          insert into private.account_handover (account, old_id, heir, new_id) values (gone, seat.profile_id, taker, player);
        end if;
      end if;

      revision := seat.deck_revision_id;
      shortcut := seat.opponent_deck_id;
      if seat.revision_owner = gone or seat.shortcut_owner = gone then
        revision := null;
        shortcut := null;
        -- A shortcut belongs to a guest of the taker. A seat on someone's own profile,
        -- or on another member's guest, keeps the player without the deck.
        if not own_profile and exists (select 1 from public.profile where id = player and owner_id = taker and kind = 'guest') then
          shortcut := private.hand_over_deck(
            gone,
            case when seat.revision_owner = gone then seat.deck_revision_id end,
            case when seat.shortcut_owner = gone then seat.opponent_deck_id end,
            taker, player, stamp);
        end if;
      end if;

      update public.game_seat
      set profile_id = player, deck_revision_id = revision, opponent_deck_id = shortcut
      where id = seat.id;
    end loop;
  end loop;

  delete from private.account_handover where account = gone;
  return old;
end;
$$;

revoke all on function private.hand_over_deck(uuid, uuid, uuid, uuid, uuid, text) from public;
revoke all on function private.on_account_deleting() from public;

create trigger account_hand_over_games
before delete on auth.users
for each row execute function private.on_account_deleting();
