-- Row-level security: which rows each signed-in account may read and change.
--
-- In plain terms (docs/accounts-and-sync-plan.md, "Security rules"):
-- * Your own tables: you read and change a row only when owner_id is you.
-- * game, game_seat, game_snapshot: you read and change them when you're a member
--   of the game. Journals and creators have extra guards (previous migration).
-- * Other people's profiles and friend's-deck shortcuts: read-only, and only when
--   they sit at one of your games.
-- * game_member: you can see your own memberships; only the server writes it.
-- Someone who isn't signed in (the "anon" role) gets nothing at all.
--
-- PowerSync reads the tables with its own database role, which skips these rules;
-- its sync streams (powersync/sync-config.yaml) make the same choices.

-- Whether the signed-in account removed this game from its history.
create function private.has_left_game(game uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_member
    where game_id = game and user_id = (select auth.uid()) and left_at is not null
  );
$$;

-- Functions in the private schema run only where a rule or trigger uses them.
revoke all on all functions in schema private from public;
grant execute on function private.is_game_member(uuid) to authenticated;
grant execute on function private.is_profile_in_my_games(uuid) to authenticated;
grant execute on function private.is_opponent_deck_in_my_games(uuid) to authenticated;
grant execute on function private.profile_account(uuid) to authenticated;
grant execute on function private.has_left_game(uuid) to authenticated;

-- Table access for the Data API. The rules below then narrow it to rows.
do $$
declare
  t text;
begin
  foreach t in array array[
    'profile', 'custom_card_status', 'custom_card_role', 'app_setting',
    'deck', 'deck_revision', 'deck_entry', 'deck_maybeboard_category', 'deck_card_annotation', 'opponent_deck',
    'game', 'game_seat', 'game_snapshot', 'game_member'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end;
$$;

-- Your own data ------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profile', 'custom_card_status', 'custom_card_role', 'app_setting',
    'deck', 'deck_revision', 'deck_entry', 'deck_maybeboard_category', 'deck_card_annotation', 'opponent_deck'
  ] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy "Owner reads and changes own rows" on public.%I for all to authenticated '
      'using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))',
      t
    );
  end loop;
end;
$$;

-- Shown with shared games ------------------------------------------------------------

create policy "Members see the players at their games" on public.profile
for select to authenticated
using (private.is_profile_in_my_games(id));

create policy "Members see the friend's decks at their games" on public.opponent_deck
for select to authenticated
using (private.is_opponent_deck_in_my_games(id));

-- Games --------------------------------------------------------------------------------

grant select, insert, update, delete on public.game, public.game_seat, public.game_snapshot to authenticated;
grant select on public.game_member to authenticated;

-- The second half covers the moment a new game is saved, before its creator has
-- been added as a member.
create policy "Members see their games" on public.game
for select to authenticated
using (
  private.is_game_member(id)
  or (created_by = (select auth.uid()) and not private.has_left_game(id))
);

create policy "Anyone signed in records a game as themselves" on public.game
for insert to authenticated
with check (created_by = (select auth.uid()));

create policy "Members change a game's result, date and settings" on public.game
for update to authenticated
using (private.is_game_member(id))
with check (private.is_game_member(id));

-- Only removes it from your history; see private.on_game_deleting.
create policy "Members remove a game from their history" on public.game
for delete to authenticated
using (private.is_game_member(id));

create policy "Members see and change seats" on public.game_seat
for all to authenticated
using (private.is_game_member(game_id))
with check (private.is_game_member(game_id));

create policy "Members see and change turn snapshots" on public.game_snapshot
for all to authenticated
using (private.is_game_member(game_id))
with check (private.is_game_member(game_id));

create policy "Accounts see their own memberships" on public.game_member
for select to authenticated
using (user_id = (select auth.uid()));
