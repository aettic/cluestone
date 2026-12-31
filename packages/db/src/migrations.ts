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
  /** Set when the migration rebuilds tables: foreign keys are switched off while it runs, then checked. */
  withoutForeignKeys?: boolean;
}

/**
 * Rebuilds a table so its definition can change (SQLite can't alter constraints): the new table is
 * filled from the old one, which is then dropped and the new one renamed. Only used by migrations
 * that set `withoutForeignKeys`, so nothing cascades while the old table is dropped.
 */
function rebuild(table: string, columns: string[], createBody: string, indexes: string[] = []): string {
  return `
CREATE TABLE ${table}_new (${createBody});
INSERT INTO ${table}_new (${columns.join(', ')}) SELECT ${columns.join(', ')} FROM ${table};
DROP TABLE ${table};
ALTER TABLE ${table}_new RENAME TO ${table};
${indexes.join('\n')}
`;
}

const deferred = 'DEFERRABLE INITIALLY DEFERRED';

/** The tables that sync, with foreign keys that may be checked at the end of a transaction. Synced rows arrive in any order. */
const deferredForeignKeys = [
  rebuild(
    'custom_card_status',
    ['id', 'profile_id', 'label', 'icon', 'color'],
    `id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profile (id) ON DELETE CASCADE ${deferred},
  label TEXT NOT NULL,
  icon TEXT,
  color TEXT`,
  ),
  rebuild(
    'custom_card_role',
    ['id', 'profile_id', 'label'],
    `id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profile (id) ON DELETE CASCADE ${deferred},
  label TEXT NOT NULL`,
  ),
  rebuild(
    'deck',
    ['id', 'profile_id', 'name', 'status', 'theorycrafted', 'bracket_level', 'artwork', 'tags', 'color_identity', 'overview', 'primer', 'created_at', 'updated_at'],
    `id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profile (id) ON DELETE CASCADE ${deferred},
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
  status TEXT NOT NULL DEFAULT 'wip' CHECK (status IN ('wip', 'ready', 'archived')),
  theorycrafted INTEGER NOT NULL DEFAULT 0,
  bracket_level INTEGER CHECK (bracket_level BETWEEN 1 AND 5),
  artwork TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  color_identity TEXT,
  overview TEXT,
  primer TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL`,
    ['CREATE INDEX deck_profile ON deck (profile_id);'],
  ),
  rebuild(
    'deck_revision',
    ['id', 'deck_id', 'number', 'created_at'],
    `id TEXT PRIMARY KEY NOT NULL,
  deck_id TEXT NOT NULL REFERENCES deck (id) ON DELETE CASCADE ${deferred},
  number INTEGER NOT NULL CHECK (number >= 1),
  created_at TEXT NOT NULL,
  UNIQUE (deck_id, number)`,
  ),
  rebuild(
    'deck_entry',
    ['id', 'revision_id', 'printing_id', 'quantity', 'finish', 'section', 'commander'],
    `id TEXT PRIMARY KEY NOT NULL,
  revision_id TEXT NOT NULL REFERENCES deck_revision (id) ON DELETE CASCADE ${deferred},
  printing_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  finish TEXT NOT NULL DEFAULT 'nonfoil' CHECK (finish IN ('nonfoil', 'foil', 'etched')),
  section TEXT NOT NULL DEFAULT 'main' CHECK (section IN ('main', 'maybeboard', 'tokens')),
  commander INTEGER NOT NULL DEFAULT 0`,
    ['CREATE INDEX deck_entry_revision ON deck_entry (revision_id);'],
  ),
  rebuild(
    'deck_card_annotation',
    ['id', 'deck_id', 'oracle_id', 'statuses', 'added_roles', 'removed_roles', 'note', 'maybeboard_category_id'],
    `id TEXT PRIMARY KEY NOT NULL,
  deck_id TEXT NOT NULL REFERENCES deck (id) ON DELETE CASCADE ${deferred},
  oracle_id TEXT NOT NULL,
  statuses TEXT NOT NULL DEFAULT '[]',
  added_roles TEXT NOT NULL DEFAULT '[]',
  removed_roles TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  maybeboard_category_id TEXT,
  UNIQUE (deck_id, oracle_id)`,
  ),
  rebuild(
    'deck_maybeboard_category',
    ['id', 'deck_id', 'name', 'position'],
    `id TEXT PRIMARY KEY NOT NULL,
  deck_id TEXT NOT NULL REFERENCES deck (id) ON DELETE CASCADE ${deferred},
  name TEXT NOT NULL,
  position INTEGER NOT NULL`,
    ['CREATE INDEX deck_maybeboard_category_deck ON deck_maybeboard_category (deck_id);'],
  ),
  rebuild(
    'opponent_deck',
    ['id', 'guest_profile_id', 'name', 'commander', 'bracket_level', 'artwork', 'linked_deck_id', 'created_at', 'updated_at'],
    `id TEXT PRIMARY KEY NOT NULL,
  guest_profile_id TEXT NOT NULL REFERENCES profile (id) ON DELETE CASCADE ${deferred},
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
  commander TEXT,
  bracket_level INTEGER CHECK (bracket_level BETWEEN 1 AND 5),
  artwork TEXT,
  linked_deck_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL`,
    ['CREATE INDEX opponent_deck_guest ON opponent_deck (guest_profile_id);'],
  ),
  rebuild(
    'game_seat',
    ['id', 'game_id', 'seat', 'profile_id', 'deck_revision_id', 'opponent_deck_id', 'color', 'partner', 'journal'],
    `id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE ${deferred},
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 5),
  profile_id TEXT NOT NULL REFERENCES profile (id) ${deferred},
  deck_revision_id TEXT REFERENCES deck_revision (id) ${deferred},
  opponent_deck_id TEXT REFERENCES opponent_deck (id) ${deferred},
  color TEXT NOT NULL CHECK (color IN ('red', 'orange', 'yellow', 'green', 'blue', 'purple')),
  partner INTEGER NOT NULL DEFAULT 0,
  journal TEXT,
  UNIQUE (game_id, seat),
  UNIQUE (game_id, color),
  CHECK (deck_revision_id IS NULL OR opponent_deck_id IS NULL)`,
    ['CREATE INDEX game_seat_profile ON game_seat (profile_id);', 'CREATE INDEX game_seat_revision ON game_seat (deck_revision_id);'],
  ),
  rebuild(
    'game_snapshot',
    ['id', 'game_id', 'turn', 'round', 'active_seat', 'life', 'commander_damage'],
    `id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE ${deferred},
  turn INTEGER NOT NULL CHECK (turn >= 1),
  round INTEGER NOT NULL CHECK (round >= 1),
  active_seat INTEGER NOT NULL,
  life TEXT NOT NULL,
  commander_damage TEXT NOT NULL,
  UNIQUE (game_id, turn)`,
  ),
].join('\n');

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
  {
    version: 7,
    name: 'Prepare for sync',
    withoutForeignKeys: true,
    // Rows from the account arrive in any order, so foreign keys are checked at the end of each
    // transaction. app_setting gets an id like every synced table (one row per setting name still).
    // sync_state is local to this device and never syncs.
    sql: `
${deferredForeignKeys}
CREATE TABLE app_setting_new (
  id TEXT PRIMARY KEY NOT NULL,
  key TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL
);
INSERT INTO app_setting_new (id, key, value)
  SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-'
    || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
    key, value
  FROM app_setting;
DROP TABLE app_setting;
ALTER TABLE app_setting_new RENAME TO app_setting;
CREATE TABLE sync_state (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`,
  },
  {
    version: 8,
    name: 'Seat colors and numbers may overlap while syncing',
    withoutForeignKeys: true,
    // Rows from the account are stored one at a time, and SQLite can't defer a UNIQUE check to the
    // end of the transaction the way the server does. Two seats swapping colors (or numbers) in one
    // sync therefore failed halfway ("UNIQUE constraint failed: game_seat.game_id, game_seat.color")
    // and the download stayed stuck. The server still enforces both rules, deferred, and the app
    // keeps them when it writes (setGameSeat), so the device only drops the immediate check.
    sql: `
${rebuild(
  'game_seat',
  ['id', 'game_id', 'seat', 'profile_id', 'deck_revision_id', 'opponent_deck_id', 'color', 'partner', 'journal'],
  `id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE ${deferred},
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 5),
  profile_id TEXT NOT NULL REFERENCES profile (id) ${deferred},
  deck_revision_id TEXT REFERENCES deck_revision (id) ${deferred},
  opponent_deck_id TEXT REFERENCES opponent_deck (id) ${deferred},
  color TEXT NOT NULL CHECK (color IN ('red', 'orange', 'yellow', 'green', 'blue', 'purple')),
  partner INTEGER NOT NULL DEFAULT 0,
  journal TEXT,
  CHECK (deck_revision_id IS NULL OR opponent_deck_id IS NULL)`,
  [
    'CREATE INDEX game_seat_game ON game_seat (game_id, seat);',
    'CREATE INDEX game_seat_profile ON game_seat (profile_id);',
    'CREATE INDEX game_seat_revision ON game_seat (deck_revision_id);',
  ],
)}
`,
  },
  {
    version: 9,
    name: 'Partner commander on a friend\'s deck',
    // A friend's deck can have a second commander (its printing id), so the tracker can show both
    // and count damage from either.
    sql: `
ALTER TABLE opponent_deck ADD COLUMN partner_commander TEXT;
`,
  },
  {
    version: 10,
    name: 'Removed friends',
    // A friend who played in saved games can't be deleted without breaking the game history, so
    // removing them just hides them from the friends list and pickers; their name stays on the games.
    sql: `
ALTER TABLE profile ADD COLUMN removed_at TEXT;
`,
  },
  {
    version: 11,
    name: 'Notes on deck revisions',
    // What the player changed in this version of the list, and why. It can change after the
    // revision has been played, unlike the cards.
    sql: `
ALTER TABLE deck_revision ADD COLUMN note TEXT;
`,
  },
  {
    version: 12,
    name: 'Friends who are accounts, and approving shared games',
    // owner_id and linked_account_id come down with the account's profiles (the app never writes them):
    // owner_id tells your own friends from the other players at a shared game, and linked_account_id
    // is the account a friend is connected to. game_member holds this account's membership of each
    // shared game: a game someone else recorded stays pending until you approve it.
    sql: `
ALTER TABLE profile ADD COLUMN owner_id TEXT;
ALTER TABLE profile ADD COLUMN linked_account_id TEXT;
CREATE TABLE game_member (
  id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved'))
);
CREATE INDEX game_member_game ON game_member (game_id);
`,
  },
  {
    version: 13,
    name: 'Shared games may name decks this device doesn\'t have',
    withoutForeignKeys: true,
    // A seat recorded by a friend can point at one of their deck revisions, whose card list never comes
    // down to this account. The device used to refuse that seat ("FOREIGN KEY constraint failed") and
    // the whole sync stopped. The seat keeps the id, and the app only follows it for your own decks.
    sql: `
${rebuild(
  'game_seat',
  ['id', 'game_id', 'seat', 'profile_id', 'deck_revision_id', 'opponent_deck_id', 'color', 'partner', 'journal'],
  `id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE ${deferred},
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 5),
  profile_id TEXT NOT NULL REFERENCES profile (id) ${deferred},
  deck_revision_id TEXT,
  opponent_deck_id TEXT REFERENCES opponent_deck (id) ${deferred},
  color TEXT NOT NULL CHECK (color IN ('red', 'orange', 'yellow', 'green', 'blue', 'purple')),
  partner INTEGER NOT NULL DEFAULT 0,
  journal TEXT,
  CHECK (deck_revision_id IS NULL OR opponent_deck_id IS NULL)`,
  [
    'CREATE INDEX game_seat_game ON game_seat (game_id, seat);',
    'CREATE INDEX game_seat_profile ON game_seat (profile_id);',
    'CREATE INDEX game_seat_revision ON game_seat (deck_revision_id);',
  ],
)}
`,
  },
  {
    version: 14,
    name: 'Rarity on cached printings',
    // Scryfall's rarity (common to mythic), kept so a deck's cards can be sorted by it. Printings cached
    // earlier have none until the next fetch, which missingPrintingIds asks for.
    sql: `
ALTER TABLE card_printing ADD COLUMN rarity TEXT;
`,
  },
  {
    version: 15,
    name: 'Prices on cached printings',
    // Scryfall's daily price estimates (JSON) and when they were fetched. Printings cached earlier have
    // neither until the next fetch, which missingPrintingIds asks for.
    sql: `
ALTER TABLE card_printing ADD COLUMN prices TEXT;
ALTER TABLE card_printing ADD COLUMN prices_at TEXT;
`,
  },
  {
    version: 16,
    name: 'Seats can have a custom color',
    withoutForeignKeys: true,
    // A seat's color is one of the six named colors or a #rrggbb picked on the color wheel.
    sql: `
${rebuild(
  'game_seat',
  ['id', 'game_id', 'seat', 'profile_id', 'deck_revision_id', 'opponent_deck_id', 'color', 'partner', 'journal'],
  `id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES game (id) ON DELETE CASCADE ${deferred},
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 5),
  profile_id TEXT NOT NULL REFERENCES profile (id) ${deferred},
  deck_revision_id TEXT,
  opponent_deck_id TEXT REFERENCES opponent_deck (id) ${deferred},
  color TEXT NOT NULL CHECK (color IN ('red', 'orange', 'yellow', 'green', 'blue', 'purple') OR color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'),
  partner INTEGER NOT NULL DEFAULT 0,
  journal TEXT,
  CHECK (deck_revision_id IS NULL OR opponent_deck_id IS NULL)`,
  [
    'CREATE INDEX game_seat_game ON game_seat (game_id, seat);',
    'CREATE INDEX game_seat_profile ON game_seat (profile_id);',
    'CREATE INDEX game_seat_revision ON game_seat (deck_revision_id);',
  ],
)}
`,
  },
  {
    version: 17,
    name: 'Profile artwork and color',
    // A player's picture (a card printing's art, shown as a circle) and their color (a seat color: named or #rrggbb).
    sql: `
ALTER TABLE profile ADD COLUMN art TEXT;
ALTER TABLE profile ADD COLUMN color TEXT;
`,
  },
];

/** The schema version this code expects. */
export const latestVersion = migrations.at(-1)?.version ?? 0;
