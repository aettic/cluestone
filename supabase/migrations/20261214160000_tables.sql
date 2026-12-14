-- Cluestone's server tables: the server copy of every synced row.
--
-- These mirror the on-device SQLite tables in packages/db/src/migrations.ts,
-- column for column, plus the additions described in
-- docs/accounts-and-sync-plan.md ("Server database"). Never edit a migration
-- after it has run on a real project: add a new file instead.
--
-- Column types are chosen so that every value comes back to the device exactly
-- as the device wrote it (PowerSync turns Postgres values into SQLite values):
-- * ids are uuid (they arrive on the device as the same lower-case text);
-- * true/false columns are boolean (they arrive as 1 or 0, as the app stores them);
-- * calendar dates are date (they arrive as YYYY-MM-DD);
-- * timestamps stay text in the app's ISO 8601 form, because PowerSync would send
--   a timestamptz back as "YYYY-MM-DD hh:mm:ss.sssZ", which sorts differently
--   from the app's "YYYY-MM-DDThh:mm:ss.sssZ";
-- * lists and nested values stay JSON text, checked with IS JSON, so the app
--   reads back exactly what it wrote.
--
-- Not on the server: oracle_card, card_printing and card_role_list (each device
-- downloads them from Scryfall) and game.live_state (an in-progress game's
-- changes since the last turn).

-- Players (database/player.md) -------------------------------------------------

create table public.profile (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- For kind 'account': the signed-in person this profile is.
  account_id uuid references auth.users (id) on delete set null,
  -- For a friend (kind 'guest'): their account, once they accept an invite (step 6e).
  -- Only the server sets it; see private.guard_profile.
  linked_account_id uuid references auth.users (id) on delete set null,
  -- 'self' (the device's "you" before signing in) becomes 'account' at first sign-in,
  -- so only these two kinds reach the server.
  kind text not null check (kind in ('account', 'guest')),
  display_name text not null,
  profile_icon text,
  created_at text not null,
  updated_at text not null,
  unique (id, owner_id),
  check (kind = 'account' or account_id is null),
  check (kind <> 'account' or account_id = owner_id),
  check (kind = 'guest' or linked_account_id is null)
);
-- One "you" per account.
create unique index profile_one_account on public.profile (account_id) where kind = 'account';
create index profile_owner on public.profile (owner_id);
create index profile_linked_account on public.profile (linked_account_id) where linked_account_id is not null;

create table public.custom_card_status (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  profile_id uuid not null,
  label text not null,
  icon text,
  color text,
  foreign key (profile_id, owner_id) references public.profile (id, owner_id) on delete cascade deferrable initially deferred
);
create index custom_card_status_owner on public.custom_card_status (owner_id);

create table public.custom_card_role (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  profile_id uuid not null,
  label text not null,
  foreign key (profile_id, owner_id) references public.profile (id, owner_id) on delete cascade deferrable initially deferred
);
create index custom_card_role_owner on public.custom_card_role (owner_id);

-- Settings that follow the account to every device, one row per setting name.
-- (On the device this table gains id and owner_id when sync arrives in step 6b/6d.)
create table public.app_setting (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null,
  value text not null check (value is json),
  unique (owner_id, key)
);

-- Decks (database/decks.md) ------------------------------------------------------
-- A child row repeats its parent's owner_id, and the two-column foreign keys make
-- sure it matches: nobody can hang a row of their own on someone else's deck.

create table public.deck (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  profile_id uuid not null,
  name text not null check (length(name) between 1 and 64),
  status text not null default 'wip' check (status in ('wip', 'ready', 'archived')),
  theorycrafted boolean not null default false,
  bracket_level integer check (bracket_level between 1 and 5),
  artwork text,
  tags text not null default '[]' check (tags is json array),
  color_identity text check (color_identity is json array),
  overview text,
  primer text,
  created_at text not null,
  updated_at text not null,
  unique (id, owner_id),
  foreign key (profile_id, owner_id) references public.profile (id, owner_id) on delete cascade deferrable initially deferred
);
create index deck_owner on public.deck (owner_id);

-- Immutable once a game has used it (the app makes a new revision instead).
create table public.deck_revision (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  deck_id uuid not null,
  number integer not null check (number >= 1),
  created_at text not null,
  unique (deck_id, number),
  unique (id, owner_id),
  foreign key (deck_id, owner_id) references public.deck (id, owner_id) on delete cascade deferrable initially deferred
);
create index deck_revision_owner on public.deck_revision (owner_id);

create table public.deck_entry (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  revision_id uuid not null,
  printing_id text not null, -- Scryfall id
  quantity integer not null check (quantity >= 1),
  finish text not null default 'nonfoil' check (finish in ('nonfoil', 'foil', 'etched')),
  section text not null default 'main' check (section in ('main', 'maybeboard', 'tokens')),
  commander boolean not null default false,
  foreign key (revision_id, owner_id) references public.deck_revision (id, owner_id) on delete cascade deferrable initially deferred
);
create index deck_entry_revision on public.deck_entry (revision_id);
create index deck_entry_owner on public.deck_entry (owner_id);

create table public.deck_maybeboard_category (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  deck_id uuid not null,
  name text not null,
  position integer not null,
  foreign key (deck_id, owner_id) references public.deck (id, owner_id) on delete cascade deferrable initially deferred
);
create index deck_maybeboard_category_deck on public.deck_maybeboard_category (deck_id);
create index deck_maybeboard_category_owner on public.deck_maybeboard_category (owner_id);

-- Per deck and Oracle card, so it survives printing swaps and revisions.
create table public.deck_card_annotation (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  deck_id uuid not null,
  oracle_id text not null, -- Scryfall oracle_id
  statuses text not null default '[]' check (statuses is json array),
  added_roles text not null default '[]' check (added_roles is json array),
  removed_roles text not null default '[]' check (removed_roles is json array),
  note text,
  maybeboard_category_id uuid,
  unique (deck_id, oracle_id),
  foreign key (deck_id, owner_id) references public.deck (id, owner_id) on delete cascade deferrable initially deferred
);
create index deck_card_annotation_owner on public.deck_card_annotation (owner_id);

-- A friend's deck: a lightweight shortcut, never a full list.
create table public.opponent_deck (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  guest_profile_id uuid not null,
  name text not null check (length(name) between 1 and 64),
  commander text, -- Scryfall printing id
  bracket_level integer check (bracket_level between 1 and 5),
  artwork text,
  linked_deck_id uuid, -- the friend's real deck, once they match it (step 6e)
  created_at text not null,
  updated_at text not null,
  foreign key (guest_profile_id, owner_id) references public.profile (id, owner_id) on delete cascade deferrable initially deferred
);
create index opponent_deck_guest on public.opponent_deck (guest_profile_id);
create index opponent_deck_owner on public.opponent_deck (owner_id);

-- Games (database/game.md) ---------------------------------------------------------
-- A game is one shared record. Who sees it is kept in game_member (next migration).

create table public.game (
  id uuid primary key,
  -- The account that recorded the game. It owns the game's guest seats.
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  played_on date not null,
  started_at text,
  ended_at text,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'paused', 'completed', 'drawn', 'abandoned')),
  winner_seat integer,
  starting_life integer not null default 40 check (starting_life > 0),
  sync_commander_damage boolean not null default true,
  starting_seat integer not null default 0,
  seat_count integer check (seat_count between 2 and 6),
  created_at text not null,
  updated_at text not null,
  check (status = 'completed' or winner_seat is null)
);
create index game_created_by on public.game (created_by);

create table public.game_seat (
  id uuid primary key,
  game_id uuid not null references public.game (id) on delete cascade,
  seat integer not null check (seat between 0 and 5),
  -- These may point at another account's rows (a friend's profile or deck), so they
  -- are plain foreign keys. private.check_seat_references limits what can be named.
  profile_id uuid not null references public.profile (id) deferrable initially deferred,
  deck_revision_id uuid references public.deck_revision (id) on delete set null deferrable initially deferred,
  opponent_deck_id uuid references public.opponent_deck (id) on delete set null deferrable initially deferred,
  color text not null check (color in ('red', 'orange', 'yellow', 'green', 'blue', 'purple')),
  partner boolean not null default false,
  journal text,
  unique (game_id, seat) deferrable initially deferred,
  unique (game_id, color) deferrable initially deferred,
  check (deck_revision_id is null or opponent_deck_id is null)
);
create index game_seat_profile on public.game_seat (profile_id);
create index game_seat_revision on public.game_seat (deck_revision_id);
create index game_seat_opponent_deck on public.game_seat (opponent_deck_id);

-- One per turn boundary, for Previous Turn, Rewind and replay.
create table public.game_snapshot (
  id uuid primary key,
  game_id uuid not null references public.game (id) on delete cascade,
  turn integer not null check (turn >= 1),
  round integer not null check (round >= 1),
  active_seat integer not null,
  life text not null check (life is json array),
  commander_damage text not null check (commander_damage is json array),
  unique (game_id, turn)
);
