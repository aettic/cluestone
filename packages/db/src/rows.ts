/**
 * Row types for the tables in migrations.ts, exactly as SQLite returns them.
 * JSON columns are strings here; use the helpers below to read them.
 */
import type { CommanderDamage, CommanderSlot, GameStatus, SeatColor, TurnSnapshot } from '@cluestone/domain';

/** SQLite has no booleans: 0 is false, 1 is true. */
export type SqlBoolean = 0 | 1;

export interface ProfileRow {
  id: string;
  account_id: string | null;
  kind: 'self' | 'guest';
  display_name: string;
  profile_icon: string | null;
  /** The printing whose art is the player's picture (a back-face artwork has its own id); null for none. */
  art: string | null;
  /** The player's color, a seat color (named or #rrggbb); null for none. */
  color: string | null;
  /** When a friend who played in saved games was removed; they're hidden but keep their name on those games. */
  removed_at: string | null;
  /** The account whose profile this is, once signed in; null for rows made on this device. Set by the account, never by the app. */
  owner_id: string | null;
  /** The account a friend is connected to (they accepted an invite); set by the account only. */
  linked_account_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeckRow {
  id: string;
  profile_id: string;
  name: string;
  status: 'wip' | 'ready' | 'archived';
  theorycrafted: SqlBoolean;
  bracket_level: number | null;
  artwork: string | null;
  tags: string;
  color_identity: string | null;
  overview: string | null;
  primer: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeckRevisionRow {
  id: string;
  deck_id: string;
  number: number;
  /** The player's note on this version. */
  note: string | null;
  created_at: string;
}

export interface DeckEntryRow {
  id: string;
  revision_id: string;
  printing_id: string;
  quantity: number;
  finish: 'nonfoil' | 'foil' | 'etched';
  section: 'main' | 'maybeboard' | 'tokens';
  commander: SqlBoolean;
}

export interface DeckCardAnnotationRow {
  id: string;
  deck_id: string;
  oracle_id: string;
  statuses: string;
  added_roles: string;
  removed_roles: string;
  note: string | null;
}

export interface OpponentDeckRow {
  id: string;
  guest_profile_id: string;
  name: string;
  commander: string | null;
  /** The second commander's printing id, for a deck with a partner. */
  partner_commander: string | null;
  bracket_level: number | null;
  artwork: string | null;
  linked_deck_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface OracleCardRow {
  id: string;
  name: string;
  type_line: string | null;
  mana_cost: string | null;
  oracle_text: string | null;
  mana_value: number | null;
  colors: string | null;
  color_identity: string | null;
  commander_legality: 'legal' | 'not_legal' | 'banned' | 'restricted' | null;
  game_changer: SqlBoolean;
  updated_at: string;
}

export interface CardPrintingRow {
  id: string;
  oracle_id: string;
  set_code: string;
  set_name: string | null;
  collector_number: string;
  language: string;
  finishes: string | null;
  image_uris: string | null;
  art_crop: string | null;
  artist: string | null;
  promo_types: string | null;
  rarity: string | null;
  prices: string | null;
  prices_at: string | null;
  updated_at: string;
}

export interface GameRow {
  id: string;
  played_on: string;
  started_at: string | null;
  ended_at: string | null;
  status: GameStatus;
  winner_seat: number | null;
  starting_life: number;
  sync_commander_damage: SqlBoolean;
  starting_seat: number;
  live_state: string | null;
  /** 2 to 6; null only for a game saved before this column existed whose live state was unreadable. */
  seat_count: number | null;
  created_at: string;
  updated_at: string;
}

export interface GameSeatRow {
  id: string;
  game_id: string;
  seat: number;
  profile_id: string;
  deck_revision_id: string | null;
  opponent_deck_id: string | null;
  color: SeatColor;
  partner: SqlBoolean;
  journal: string | null;
}

export interface GameSnapshotRow {
  id: string;
  game_id: string;
  turn: number;
  round: number;
  active_seat: number;
  life: string;
  commander_damage: string;
}

/** One entry of game_snapshot.commander_damage, as described in database/game.md. */
export interface CommanderDamageEntry {
  receiving_seat: number;
  source_seat: number;
  /** 1 for the seat's first commander, 2 for its partner. */
  commander: 1 | 2;
  amount: number;
}

/** Reads a JSON list column, returning [] for empty or unreadable values. */
export function readJsonList(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/** Stores only non-zero damage, as a list of entries. */
export function commanderDamageToEntries(damage: CommanderDamage): CommanderDamageEntry[] {
  const entries: CommanderDamageEntry[] = [];
  damage.forEach((row, receiving) =>
    row.forEach((pair, source) =>
      pair.forEach((amount, slot) => {
        if (amount) entries.push({ receiving_seat: receiving, source_seat: source, commander: (slot + 1) as 1 | 2, amount });
      }),
    ),
  );
  return entries;
}

export function commanderDamageFromEntries(entries: readonly CommanderDamageEntry[], seatCount: number): CommanderDamage {
  const damage: CommanderDamage = Array.from({ length: seatCount }, () => Array.from({ length: seatCount }, () => [0, 0]));
  for (const { receiving_seat, source_seat, commander, amount } of entries) {
    const pair = damage[receiving_seat]?.[source_seat];
    const slot: CommanderSlot = commander === 2 ? 1 : 0;
    if (pair && receiving_seat !== source_seat && Number.isSafeInteger(amount) && amount > 0) pair[slot] = amount;
  }
  return damage;
}

export function snapshotToRow(id: string, gameId: string, snapshot: TurnSnapshot): GameSnapshotRow {
  return {
    id,
    game_id: gameId,
    turn: snapshot.turn,
    round: snapshot.round,
    active_seat: snapshot.activeSeat,
    life: JSON.stringify(snapshot.life),
    commander_damage: JSON.stringify(commanderDamageToEntries(snapshot.commanderDamage)),
  };
}

/**
 * The end of a game is saved as one more snapshot, one turn past the last, with the active seat
 * stored as `-(seat + 1)`. It syncs like any snapshot (game.live_state stays on the device), so
 * every device can replay to the final life totals. Older games have none.
 */
export function endSnapshotToRow(id: string, gameId: string, snapshot: TurnSnapshot): GameSnapshotRow {
  return snapshotToRow(id, gameId, { ...snapshot, turn: snapshot.turn + 1, activeSeat: -(snapshot.activeSeat + 1) });
}

/** True for the row endSnapshotToRow writes. */
export function isEndSnapshotRow(row: GameSnapshotRow): boolean {
  return row.active_seat < 0;
}

/** The game's state as it ended, from an end-of-game row. */
export function endSnapshotFromRow(row: GameSnapshotRow): TurnSnapshot {
  return { ...snapshotFromRow(row), turn: row.turn - 1, activeSeat: -row.active_seat - 1 };
}

export function snapshotFromRow(row: GameSnapshotRow): TurnSnapshot {
  const life = JSON.parse(row.life) as number[];
  const entries = JSON.parse(row.commander_damage) as CommanderDamageEntry[];
  return {
    turn: row.turn,
    round: row.round,
    activeSeat: row.active_seat,
    life,
    commanderDamage: commanderDamageFromEntries(entries, life.length),
  };
}

/** This account's membership of a shared game. Only ever comes down from the account. */
export interface GameMemberRow {
  id: string;
  game_id: string;
  user_id: string;
  /** 'pending' until the player approves a game someone else recorded; only approved games count. */
  status: 'pending' | 'approved';
}
