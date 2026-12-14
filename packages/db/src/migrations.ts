/**
 * The on-device SQLite schema, as an ordered list of migrations.
 *
 * Never edit a migration after it has shipped: add a new one at the end.
 * The database remembers which migrations have run in `PRAGMA user_version`.
 *
 * Conventions (they keep a later move to PowerSync sync simple):
 * - every table has a text `id` primary key holding a UUID (Scryfall's id for cached cards);
 * - true/false values are INTEGER 0 or 1;
 * - lists and nested values are JSON text;
 * - dates are text: `YYYY-MM-DD` for calendar dates, ISO 8601 UTC for timestamps.
 *
 * The tables follow database/player.md, decks.md, cards.md and game.md.
 */

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const migrations: readonly Migration[] = [
  {
    version: 1,
    name: 'Initial schema',
    sql: `
-- Players (database/player.md) -------------------------------------------------

CREATE TABLE profile (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('self', 'guest')),
  display_name TEXT NOT NULL,
  profile_icon TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Only one "you" per device.
CREATE UNIQUE INDEX profile_one_self ON profile (kind) WHERE kind = 'self';

CREATE TABLE custom_card_status (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profile (id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  icon TEXT,
  color TEXT
);

CREATE TABLE custom_card_role (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profile (id) ON DELETE CASCADE,
  label TEXT NOT NULL
);

-- Card cache from Scryfall (database/cards.md) ------------------------------------
-- No foreign keys into the cache: decks keep working while a card is not cached yet.

CREATE TABLE oracle_card (
  id TEXT PRIMARY KEY NOT NULL, -- Scryfall oracle_id
  name TEXT NOT NULL,
  type_line TEXT,
  mana_cost TEXT,
  oracle_text TEXT,
  mana_value REAL,
  colors TEXT, -- JSON array
  color_identity TEXT, -- JSON array
  commander_legality TEXT CHECK (commander_legality IN ('legal', 'not_legal', 'banned', 'restricted')),
  game_changer INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE INDEX oracle_card_name ON oracle_card (name COLLATE NOCASE);

CREATE TABLE card_printing (
  id TEXT PRIMARY KEY NOT NULL, -- Scryfall id
  oracle_id TEXT NOT NULL,
  set_code TEXT NOT NULL,
  set_name TEXT,
  collector_number TEXT NOT NULL,
  language TEXT NOT NULL,
  finishes TEXT, -- JSON array: nonfoil, foil, etched
  image_uris TEXT, -- JSON
  art_crop TEXT,
  artist TEXT,
  promo_types TEXT, -- JSON array
  updated_at TEXT NOT NULL
);
CREATE INDEX card_printing_oracle ON card_printing (oracle_id);

-- Decks (database/decks.md) -------------------------------------------------------

CREATE TABLE deck (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profile (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
  status TEXT NOT NULL DEFAULT 'wip' CHECK (status IN ('wip', 'ready', 'archived')),
  theorycrafted INTEGER NOT NULL DEFAULT 0,
  bracket_level INTEGER CHECK (bracket_level BETWEEN 1 AND 5),
  artwork TEXT,
  tags TEXT NOT NULL DEFAULT '[]', -- JSON array
  color_identity TEXT, -- JSON array; last known identity, kept when a commander's is unknown
  overview TEXT,
  primer TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX deck_profile ON deck (profile_id);

-- Immutable once a game has used it.
CREATE TABLE deck_revision (
  id TEXT PRIMARY KEY NOT NULL,
  deck_id TEXT NOT NULL REFERENCES deck (id) ON DELETE CASCADE,
  number INTEGER NOT NULL CHECK (number >= 1),
  created_at TEXT NOT NULL,
  UNIQUE (deck_id, number)
);

CREATE TABLE deck_entry (
  id TEXT PRIMARY KEY NOT NULL,
  revision_id TEXT NOT NULL REFERENCES deck_revision (id) ON DELETE CASCADE,
  printing_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  finish TEXT NOT NULL DEFAULT 'nonfoil' CHECK (finish IN ('nonfoil', 'foil', 'etched')),
  section TEXT NOT NULL DEFAULT 'main' CHECK (section IN ('main', 'maybeboard', 'tokens')),
  commander INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX deck_entry_revision ON deck_entry (revision_id);

-- Per deck and Oracle card, so it survives printing swaps and revisions.
CREATE TABLE deck_card_annotation (
  id TEXT PRIMARY KEY NOT NULL,
  deck_id TEXT NOT NULL REFERENCES deck (id) ON DELETE CASCADE,
  oracle_id TEXT NOT NULL,
  statuses TEXT NOT NULL DEFAULT '[]', -- JSON array
  added_roles TEXT NOT NULL DEFAULT '[]', -- JSON array
  removed_roles TEXT NOT NULL DEFAULT '[]', -- JSON array
  note TEXT,
  UNIQUE (deck_id, oracle_id)
);

-- A friend's deck: a lightweight shortcut, never a full list.
CREATE TABLE opponent_deck (
  id TEXT PRIMARY KEY NOT NULL,
  guest_profile_id TEXT NOT NULL REFERENCES profile (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
  commander TEXT, -- printing id
  bracket_level INTEGER CHECK (bracket_level BETWEEN 1 AND 5),
  artwork TEXT,
  linked_deck_id TEXT, -- a real deck on the owner's account, once linked
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX opponent_deck_guest ON opponent_deck (guest_profile_id);

-- Games (database/game.md) --------------------------------------------------------

CREATE TABLE game (
  id TEXT PRIMARY KEY NOT NULL,
  played_on TEXT NOT NULL, -- local calendar date, YYYY-MM-DD
  started_at TEXT,
  ended_at TEXT,
  status TEXT NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'paused', 'completed', 'drawn', 'abandoned')),
  winner_seat INTEGER,
  starting_life INTEGER NOT NULL DEFAULT 40 CHECK (starting_life > 0),
  sync_commander_damage INTEGER NOT NULL DEFAULT 1,
  starting_seat INTEGER NOT NULL DEFAULT 0,
  live_state TEXT, -- JSON: values changed since the current turn's snapshot, so a game survives the app closing
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (status = 'completed' OR winner_seat IS NULL)
);
CREATE INDEX game_played_on ON game (played_on);

CREATE TABLE game_seat (
  id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE,
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 5),
  profile_id TEXT NOT NULL REFERENCES profile (id),
  deck_revision_id TEXT REFERENCES deck_revision (id),
  opponent_deck_id TEXT REFERENCES opponent_deck (id),
  color TEXT NOT NULL CHECK (color IN ('red', 'orange', 'yellow', 'green', 'blue', 'purple')),
  partner INTEGER NOT NULL DEFAULT 0,
  journal TEXT,
  UNIQUE (game_id, seat),
  UNIQUE (game_id, color),
  CHECK (deck_revision_id IS NULL OR opponent_deck_id IS NULL)
);
CREATE INDEX game_seat_profile ON game_seat (profile_id);
CREATE INDEX game_seat_revision ON game_seat (deck_revision_id);

-- One per turn boundary, for Previous Turn, Rewind and replay.
CREATE TABLE game_snapshot (
  id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE,
  turn INTEGER NOT NULL CHECK (turn >= 1),
  round INTEGER NOT NULL CHECK (round >= 1),
  active_seat INTEGER NOT NULL,
  life TEXT NOT NULL, -- JSON array, one entry per seat
  commander_damage TEXT NOT NULL, -- JSON array of { receiving_seat, source_seat, commander, amount }
  UNIQUE (game_id, turn)
);
`,
  },
  {
    version: 2,
    name: 'Card role lists',
    sql: `
-- Card names per default role, downloaded from Scryfall Tagger and refreshed monthly.
CREATE TABLE card_role_list (
  id TEXT PRIMARY KEY NOT NULL, -- the role id, such as ramp
  names TEXT NOT NULL, -- JSON array of card names
  updated_at TEXT NOT NULL
);
`,
  },
  {
    version: 3,
    name: 'Rebuild card role lists',
    // A development build briefly created version 2 with a "role" key column.
    // The table is only a download cache, so it is rebuilt.
    sql: `
DROP TABLE card_role_list;
CREATE TABLE card_role_list (
  id TEXT PRIMARY KEY NOT NULL, -- the role id, such as ramp
  names TEXT NOT NULL, -- JSON array of card names
  updated_at TEXT NOT NULL
);
`,
  },
  {
    version: 4,
    name: 'App settings',
    sql: `
-- Settings kept on this device, such as whether archived decks show in the gallery.
CREATE TABLE app_setting (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL -- JSON
);
`,
  },
  {
    version: 5,
    name: 'Game seat count',
    // Logged games (entered after the fact) have no live tracker state, so the
    // number of seats is kept on the game itself.
    sql: `
ALTER TABLE game ADD COLUMN seat_count INTEGER CHECK (seat_count BETWEEN 2 AND 6);
UPDATE game SET seat_count = json_extract(live_state, '$.seatCount') WHERE live_state IS NOT NULL AND json_valid(live_state);
`,
  },
  {
    version: 6,
    name: 'Maybeboard categories',
    // The player's own groups for a deck's maybeboard, in the order they were
    // made. Which group a card is in is kept per deck and Oracle card on its
    // annotation, so it survives printing swaps, moves and new revisions.
    sql: `
CREATE TABLE deck_maybeboard_category (
  id TEXT PRIMARY KEY NOT NULL,
  deck_id TEXT NOT NULL REFERENCES deck (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL
);
CREATE INDEX deck_maybeboard_category_deck ON deck_maybeboard_category (deck_id);
ALTER TABLE deck_card_annotation ADD COLUMN maybeboard_category_id TEXT;
`,
  },
];

/** The schema version this code expects. */
export const latestVersion = migrations.at(-1)?.version ?? 0;
