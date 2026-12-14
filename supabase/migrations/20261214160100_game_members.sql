-- Who sees each game, and the rules that keep shared games consistent.
--
-- game_member lists the accounts that see a game: the account that recorded it,
-- plus every account seated at it (an account's own profile, or a friend's guest
-- profile once that friend has linked their account). Triggers keep it up to
-- date; the app never writes it.
--
-- "Remove from my history" is a delete of the game: it only marks the remover
-- as having left, and the row is deleted for good once nobody is left.

-- The private schema holds helpers that the Data API does not publish.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.game_member (
  game_id uuid not null references public.game (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  -- Set when this account removes the game from its history. It isn't added back.
  left_at timestamptz,
  primary key (game_id, user_id)
);
create index game_member_user on public.game_member (user_id) where left_at is null;

-- Helpers used by the security rules. They are "security definer" so that a rule
-- on one table can look at another table without running that table's rules
-- (which would loop). Each one only answers about the signed-in account.

create function private.is_game_member(game uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_member
    where game_id = game and user_id = (select auth.uid()) and left_at is null
  );
$$;

-- A profile seated at one of my games (so I can show its name).
create function private.is_profile_in_my_games(profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_seat s
    join public.game_member m on m.game_id = s.game_id
    where s.profile_id = profile and m.user_id = (select auth.uid()) and m.left_at is null
  );
$$;

-- A friend's-deck shortcut used at one of my games.
create function private.is_opponent_deck_in_my_games(deck uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_seat s
    join public.game_member m on m.game_id = s.game_id
    where s.opponent_deck_id = deck and m.user_id = (select auth.uid()) and m.left_at is null
  );
$$;

-- The account a profile stands for: its own account, or a linked friend's.
create function private.profile_account(profile uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p.account_id, p.linked_account_id) from public.profile p where p.id = profile;
$$;

-- Membership -------------------------------------------------------------------------

create function private.add_seat_member(game uuid, profile uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.game_member (game_id, user_id)
  select game, private.profile_account(profile)
  where private.profile_account(profile) is not null
  on conflict do nothing;
$$;

create function private.on_game_inserted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null then
    insert into public.game_member (game_id, user_id) values (new.id, new.created_by) on conflict do nothing;
  end if;
  return null;
end;
$$;

create trigger game_add_creator
after insert on public.game
for each row execute function private.on_game_inserted();

create function private.on_seat_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.add_seat_member(new.game_id, new.profile_id);
  return null;
end;
$$;

create trigger game_seat_add_member
after insert or update of profile_id on public.game_seat
for each row execute function private.on_seat_changed();

-- When a friend links their account (step 6e), every game they sat at becomes theirs too.
create function private.on_profile_linked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.linked_account_id is not null and new.linked_account_id is distinct from old.linked_account_id then
    insert into public.game_member (game_id, user_id)
    select distinct s.game_id, new.linked_account_id from public.game_seat s where s.profile_id = new.id
    on conflict do nothing;
  end if;
  return null;
end;
$$;

create trigger profile_add_linked_games
after update of linked_account_id on public.profile
for each row execute function private.on_profile_linked();

-- "Remove from my history" ---------------------------------------------------------
-- A signed-in member's delete marks them as having left. The game is deleted only
-- when nobody is left. Deletes by the server itself (no signed-in account, such as
-- the delete-account function) go through as they are.

create function private.on_game_deleting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    return old;
  end if;
  update public.game_member set left_at = now() where game_id = old.id and user_id = me and left_at is null;
  if exists (select 1 from public.game_member where game_id = old.id and left_at is null) then
    return null; -- others still have it: keep the row
  end if;
  return old;
end;
$$;

create trigger game_remove_from_history
before delete on public.game
for each row execute function private.on_game_deleting();

-- Guards ------------------------------------------------------------------------------
-- Rules that row-level security can't express by itself. They apply to signed-in
-- accounts; the server's own work (no signed-in account) is trusted.

-- The account that recorded a game stays the same.
create function private.guard_game()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

create trigger game_keep_creator
before update on public.game
for each row execute function private.guard_game();

-- A friend's linked account is set only by the server, when they accept an invite.
create function private.guard_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' and new.linked_account_id is not null then
      raise exception 'linked_account_id is set by accepting an invite' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.linked_account_id is distinct from old.linked_account_id then
      raise exception 'linked_account_id is set by accepting an invite' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profile_guard
before insert or update on public.profile
for each row execute function private.guard_profile();

-- A seat may only name players and decks the editor already knows about, and its
-- journal belongs to that seat's player (or, for a guest seat, to whoever recorded
-- the game).
create function private.guard_seat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  player uuid;
  creator uuid;
begin
  if me is null then
    return new;
  end if;

  if tg_op = 'INSERT' or new.profile_id is distinct from old.profile_id then
    if not exists (select 1 from public.profile where id = new.profile_id and owner_id = me)
       and not private.is_profile_in_my_games(new.profile_id) then
      raise exception 'seat names a player you do not know' using errcode = '42501';
    end if;
  end if;

  if new.deck_revision_id is not null and (tg_op = 'INSERT' or new.deck_revision_id is distinct from old.deck_revision_id) then
    if not exists (
      select 1 from public.deck_revision r
      where r.id = new.deck_revision_id
        and (r.owner_id = me or r.owner_id = private.profile_account(new.profile_id))
    ) then
      raise exception 'seat names a deck that is not yours or this player''s' using errcode = '42501';
    end if;
  end if;

  if new.opponent_deck_id is not null and (tg_op = 'INSERT' or new.opponent_deck_id is distinct from old.opponent_deck_id) then
    if not exists (select 1 from public.opponent_deck where id = new.opponent_deck_id and owner_id = me)
       and not private.is_opponent_deck_in_my_games(new.opponent_deck_id) then
      raise exception 'seat names a friend''s deck you do not know' using errcode = '42501';
    end if;
  end if;

  if new.journal is distinct from (case when tg_op = 'UPDATE' then old.journal end) then
    player := private.profile_account(new.profile_id);
    select created_by into creator from public.game where id = new.game_id;
    if not (player is not distinct from me or (player is null and creator is not distinct from me)) then
      raise exception 'only that seat''s player can change its journal' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger game_seat_guard
before insert or update on public.game_seat
for each row execute function private.guard_seat();
