-- Friends who are real accounts (step 6e): invites, two-way friendship, deck matching and
-- approval of games someone else recorded. See docs/accounts-and-sync-plan.md, "Shared games and friends".
--
-- In plain terms:
-- * A friend on your device is a guest profile. You send them an invite link; when they accept,
--   the guest profile is linked to their account (profile.linked_account_id) and they get you, and
--   your decks as shortcuts, as a friend in their own account.
-- * A game someone else recorded reaches you as "pending". It counts in your history and stats
--   only after you approve it. Declining removes it from your account; it stays intact for the
--   person who recorded it.
-- * A change to a game's result, date or seats sends everyone else's approval back to pending.
--   (private.reset_approvals; one trigger each on game and game_seat to switch off if that choice changes.)

-- Who may set server-owned columns -----------------------------------------------------------
-- The functions below run for a signed-in account but need to do things the account can't do
-- directly. They say so by turning this setting on for the current transaction.

create function private.is_server_write()
returns boolean
language sql
stable
set search_path = ''
as $$ select coalesce(current_setting('cluestone.server_write', true), '') = 'on' $$;

-- Approval ------------------------------------------------------------------------------------

alter table public.game_member
  add column id uuid not null default gen_random_uuid(),
  add column status text not null default 'approved' check (status in ('pending', 'approved'));
-- PowerSync identifies a row by its id, so id becomes the primary key (a game and account still
-- appear once).
alter table public.game_member drop constraint game_member_pkey, add primary key (id), add unique (game_id, user_id);

-- Who may see a game: members who haven't removed or declined it (pending or approved).
create or replace function private.is_game_member(game uuid)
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

-- Who may change a game: members who approved it.
create function private.can_edit_game(game uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_member
    where game_id = game and user_id = (select auth.uid()) and left_at is null and status = 'approved'
  );
$$;
grant execute on function private.can_edit_game(uuid) to authenticated;

-- A new member is pending, unless they recorded the game.
create or replace function private.add_seat_member(game uuid, profile uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.game_member (game_id, user_id, status)
  select game, private.profile_account(profile),
    case when private.profile_account(profile) is not distinct from (select g.created_by from public.game g where g.id = game)
      then 'approved' else 'pending' end
  where private.profile_account(profile) is not null
  on conflict do nothing;
$$;

create or replace function private.on_game_inserted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null then
    insert into public.game_member (game_id, user_id, status) values (new.id, new.created_by, 'approved') on conflict do nothing;
  end if;
  return null;
end;
$$;

create or replace function private.on_profile_linked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.linked_account_id is not null and new.linked_account_id is distinct from old.linked_account_id then
    insert into public.game_member (game_id, user_id, status)
    select distinct s.game_id, new.linked_account_id,
      case when g.created_by = new.linked_account_id then 'approved' else 'pending' end
    from public.game_seat s join public.game g on g.id = s.game_id
    where s.profile_id = new.id
    on conflict do nothing;
  end if;
  return null;
end;
$$;

-- Only members who approved a game change it; a pending member can read it and decide.
drop policy "Members change a game's result, date and settings" on public.game;
create policy "Approved members change a game's result, date and settings" on public.game
for update to authenticated
using (private.can_edit_game(id))
with check (private.can_edit_game(id));

drop policy "Members see and change seats" on public.game_seat;
create policy "Members see seats" on public.game_seat
for select to authenticated using (private.is_game_member(game_id));
create policy "Approved members change seats" on public.game_seat
for insert to authenticated with check (private.can_edit_game(game_id));
create policy "Approved members update seats" on public.game_seat
for update to authenticated using (private.can_edit_game(game_id)) with check (private.can_edit_game(game_id));
create policy "Approved members remove seats" on public.game_seat
for delete to authenticated using (private.can_edit_game(game_id));

drop policy "Members see and change turn snapshots" on public.game_snapshot;
create policy "Members see turn snapshots" on public.game_snapshot
for select to authenticated using (private.is_game_member(game_id));
create policy "Approved members change turn snapshots" on public.game_snapshot
for insert to authenticated with check (private.can_edit_game(game_id));
create policy "Approved members update turn snapshots" on public.game_snapshot
for update to authenticated using (private.can_edit_game(game_id)) with check (private.can_edit_game(game_id));
create policy "Approved members remove turn snapshots" on public.game_snapshot
for delete to authenticated using (private.can_edit_game(game_id));

-- A game the creator is saving: the creator is added as a member after the insert, so the
-- seat rule above needs the same allowance the game's own select rule has.
drop policy "Approved members change seats" on public.game_seat;
create policy "Approved members change seats" on public.game_seat
for insert to authenticated
with check (
  private.can_edit_game(game_id)
  or exists (select 1 from public.game g where g.id = game_id and g.created_by = (select auth.uid()) and not private.has_left_game(g.id))
);
drop policy "Approved members change turn snapshots" on public.game_snapshot;
create policy "Approved members change turn snapshots" on public.game_snapshot
for insert to authenticated
with check (
  private.can_edit_game(game_id)
  or exists (select 1 from public.game g where g.id = game_id and g.created_by = (select auth.uid()) and not private.has_left_game(g.id))
);

-- Anyone's change to what a game says puts the other players' approval back to pending.
create function private.reset_approvals(game uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.game_member set status = 'pending'
  where game_id = game and status = 'approved' and left_at is null
    and (select auth.uid()) is not null and user_id <> (select auth.uid()) and not private.is_server_write();
$$;

create function private.on_game_edited()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.played_on, new.status, new.winner_seat, new.seat_count)
     is distinct from (old.played_on, old.status, old.winner_seat, old.seat_count) then
    perform private.reset_approvals(new.id);
  end if;
  return null;
end;
$$;
create trigger game_edit_resets_approvals
after update on public.game
for each row execute function private.on_game_edited();

create function private.on_seat_edited()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.reset_approvals(old.game_id);
  elsif tg_op = 'INSERT' then
    perform private.reset_approvals(new.game_id);
  elsif (new.seat, new.profile_id, new.deck_revision_id, new.opponent_deck_id)
        is distinct from (old.seat, old.profile_id, old.deck_revision_id, old.opponent_deck_id) then
    perform private.reset_approvals(new.game_id);
  end if;
  return null;
end;
$$;
create trigger game_seat_edit_resets_approvals
after insert or update or delete on public.game_seat
for each row execute function private.on_seat_edited();

-- Approve or decline a game (the app calls these; members can't write game_member themselves).
create function public.respond_to_game(game uuid, approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if approve then
    update public.game_member set status = 'approved'
    where game_id = game and user_id = (select auth.uid()) and left_at is null;
  else
    -- Declining takes the game out of this account only; everyone else keeps it.
    update public.game_member set left_at = now()
    where game_id = game and user_id = (select auth.uid()) and left_at is null;
  end if;
end;
$$;

create function public.approve_all_games()
returns integer
language sql
security definer
set search_path = ''
as $$
  with changed as (
    update public.game_member set status = 'approved'
    where user_id = (select auth.uid()) and left_at is null and status = 'pending'
    returning 1
  )
  select count(*)::integer from changed;
$$;

-- Friends ---------------------------------------------------------------------------------------

-- Each account has at most one friend entry per other account.
create unique index profile_one_friend_per_account on public.profile (owner_id, linked_account_id) where linked_account_id is not null;

-- linked_account_id is set only by accepting an invite.
create or replace function private.guard_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not private.is_server_write() then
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

-- A friend's-deck shortcut can be matched to the friend's real deck only through link_opponent_deck
-- (by the friend) or refresh_friend_decks (their own decks). Anything else keeps the old value.
create function private.guard_opponent_deck()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not private.is_server_write() then
    if tg_op = 'INSERT' then
      new.linked_deck_id := null;
    else
      new.linked_deck_id := old.linked_deck_id;
    end if;
  end if;
  return new;
end;
$$;
create trigger opponent_deck_guard
before insert or update on public.opponent_deck
for each row execute function private.guard_opponent_deck();

-- Invites -------------------------------------------------------------------------------------------

create table public.invite (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references auth.users (id) on delete cascade,
  -- The friend entry (a guest profile of the inviter) that becomes linked.
  profile_id uuid not null references public.profile (id) on delete cascade,
  -- Only a hash of the link's secret is kept.
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz
);
create index invite_profile on public.invite (profile_id);
alter table public.invite enable row level security;
revoke all on public.invite from anon, authenticated;
grant all on public.invite to service_role;

create function private.invite_hash(token text)
returns text
language sql
immutable
set search_path = ''
as $$ select encode(sha256(convert_to(token, 'UTF8')), 'hex') $$;

create function private.now_text()
returns text
language sql
stable
set search_path = ''
as $$ select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

-- Makes (or replaces) the invite link for one of your friends; returns its secret.
create function public.create_invite(friend uuid)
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
  delete from public.invite where profile_id = friend and accepted_at is null;
  insert into public.invite (inviter_id, profile_id, token_hash, expires_at)
  values (me, friend, private.invite_hash(token), now() + interval '7 days');
  return token;
end;
$$;

-- What the accept screen shows before the person decides. Works signed out, so the page can say who invited you.
create function public.preview_invite(token text)
returns table (status text, inviter_name text, friend_name text, games integer)
language sql
security definer
set search_path = ''
as $$
  with found as (
    select i.*, (select p.display_name from public.profile p where p.owner_id = i.inviter_id and p.kind = 'account') as inviter_name,
      f.display_name as friend_name,
      (select count(distinct s.game_id)::integer from public.game_seat s where s.profile_id = i.profile_id) as games
    from public.invite i join public.profile f on f.id = i.profile_id
    where i.token_hash = private.invite_hash(token)
  )
  select case when accepted_at is not null then 'used' when expires_at < now() then 'expired' else 'ok' end,
    coalesce(inviter_name, 'Someone'), friend_name, games
  from found
  union all
  select 'unknown', null, null, null where not exists (select 1 from found);
$$;

-- The decks an account shows its friends: name, commander, art and bracket, never the card list.
create function private.shared_decks(account uuid)
returns table (deck uuid, name text, commander text, partner text, artwork text, bracket integer)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.name,
    (select e.printing_id from public.deck_entry e where e.revision_id = r.id and e.section = 'main' and e.commander order by e.id limit 1),
    (select e.printing_id from public.deck_entry e where e.revision_id = r.id and e.section = 'main' and e.commander order by e.id limit 1 offset 1),
    d.artwork, d.bracket_level
  from public.deck d
  left join lateral (select dr.id from public.deck_revision dr where dr.deck_id = d.id order by dr.number desc limit 1) r on true
  where d.owner_id = account and d.status <> 'archived';
$$;

-- Adds the inviter's decks to an account as friend's-deck shortcuts, and keeps them current.
-- The shortcut names the real deck (linked_deck_id) so games with it count in the inviter's stats.
create function private.refresh_shortcuts(owner uuid, friend uuid, account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  stamp text := private.now_text();
begin
  perform set_config('cluestone.server_write', 'on', true);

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

-- Brings a connected friend's decks up to date in your account (the app calls it when you open Friends).
create function public.refresh_friend_decks(friend uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  account uuid;
begin
  select linked_account_id into account from public.profile where id = friend and owner_id = me and kind = 'guest';
  if account is null then return; end if;
  perform private.refresh_shortcuts(me, friend, account);
end;
$$;

-- Accepts an invite: links the inviter's friend entry to you, and adds the inviter (and their decks)
-- as a friend of yours. `existing_friend` lets you connect a friend you already have instead of a new one.
create function public.accept_invite(token text, existing_friend uuid default null)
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
  if inv.accepted_at is not null then raise exception 'invite_used' using errcode = 'P0001'; end if;
  if inv.expires_at < now() then raise exception 'invite_expired' using errcode = 'P0001'; end if;
  if inv.inviter_id = me then raise exception 'invite_own' using errcode = 'P0001'; end if;
  if exists (select 1 from public.profile where owner_id = inv.inviter_id and linked_account_id = me) then
    raise exception 'invite_already_friends' using errcode = 'P0001';
  end if;

  perform set_config('cluestone.server_write', 'on', true);
  select left(display_name, 32) into inviter_name from public.profile where owner_id = inv.inviter_id and kind = 'account';
  inviter_name := coalesce(inviter_name, 'Friend');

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

  update public.invite set accepted_by = me, accepted_at = now() where id = inv.id;
  perform set_config('cluestone.server_write', 'off', true);
  return jsonb_build_object('inviter_name', inviter_name, 'inviter_friend_id', inv.profile_id, 'my_friend_id', mine);
end;
$$;

-- You match a friend's-deck shortcut to your own real deck (or clear it with a null deck).
create function public.link_opponent_deck(shortcut uuid, target_deck uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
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
  update public.opponent_deck set linked_deck_id = target_deck, updated_at = private.now_text() where id = shortcut;
  perform set_config('cluestone.server_write', 'off', true);
end;
$$;

-- Who may call what ---------------------------------------------------------------------------------
revoke all on function public.create_invite(uuid), public.preview_invite(text), public.accept_invite(text, uuid),
  public.refresh_friend_decks(uuid), public.link_opponent_deck(uuid, uuid), public.respond_to_game(uuid, boolean),
  public.approve_all_games() from public, anon, authenticated;
grant execute on function public.create_invite(uuid), public.accept_invite(text, uuid), public.refresh_friend_decks(uuid),
  public.link_opponent_deck(uuid, uuid), public.respond_to_game(uuid, boolean), public.approve_all_games() to authenticated;
grant execute on function public.preview_invite(text) to anon, authenticated;
revoke all on function private.is_server_write(), private.invite_hash(text), private.now_text(),
  private.reset_approvals(uuid), private.refresh_shortcuts(uuid, uuid, uuid), private.shared_decks(uuid) from public;
grant execute on function private.is_server_write() to authenticated;
