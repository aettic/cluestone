import { type GameEnding, type SeatColor, type TurnSnapshot, defaultSeatColors, gameRecord, seatCounts, seatOutcome } from '@cluestone/domain';
import type { GameRecord } from '@cluestone/domain';

import { localDate } from './games';
import { deckSeats, isApproved, isLinkedToMe, isPending } from './shared';
import type { SqlDatabase } from './migrate';
import { type GameRow, type GameSeatRow, type GameSnapshotRow, endSnapshotFromRow, isEndSnapshotRow, snapshotFromRow } from './rows';

/**
 * The game history, following database/game.md: one shared record per game,
 * with a seat for each player, the deck they played and their journal.
 *
 * - A seat's player and deck are chosen in the tracker (before, during or at
 *   the end of a game) or when logging a game by hand.
 * - Choosing one of your decks links the seat to that deck's current revision,
 *   which then stays as it is: the next change to the list makes a new
 *   revision (decks.ts). So a game always points at the list that was played.
 * - A friend's deck is linked by its opponent deck shortcut.
 */

/** Who sits in a seat, and with which deck: one of the player's own decks, a friend's deck shortcut, or none. */
export interface SeatPlayer {
  profileId: string;
  deckId?: string | null;
  opponentDeckId?: string | null;
}

/** A seat of a saved game, with the names and art to show it. */
export interface GameSeatDetail extends GameSeatRow {
  player_name: string;
  player_kind: 'self' | 'guest';
  /** Your deck's id, for a seat played with one of your decks. */
  deck_id: string | null;
  revision_number: number | null;
  /** The deck's name, yours or a friend's; null when no deck was chosen. */
  deck_name: string | null;
  /** The printing whose art stands for the deck: its chosen artwork or commander. */
  cover_printing_id: string | null;
  /** The printing of the deck's second commander, when it has one (a partner); null otherwise. */
  partner_printing_id: string | null;
  /** The printing of the deck's first commander (not its chosen artwork); null without a deck or commander. */
  commander_printing_id: string | null;
}

/** An ended game, as listed in the game history. */
export interface GameSummary extends Omit<GameRow, 'live_state'> {
  /** The turn and round the game ended on; null for a game logged by hand. */
  turns: number | null;
  rounds: number | null;
  /** Seats with a player chosen, by seat number. Seats without one are left out. */
  seats: GameSeatDetail[];
}

/** A saved game with its turn-by-turn snapshots, for the game page and replay. */
export interface GameDetail extends GameSummary {
  /** The values at the start of each turn, in order. Empty for a logged game. */
  snapshots: TurnSnapshot[];
  /** The values when the game ended (or where it stands now). */
  final: TurnSnapshot | null;
  colors: SeatColor[];
  partner: boolean[];
}

const ended = `game.status IN ('completed', 'drawn', 'abandoned')`;

const seatColumns = `seat.*,
  profile.display_name AS player_name,
  CASE WHEN profile.kind = 'self' OR ${isLinkedToMe('profile')} THEN 'self' ELSE 'guest' END AS player_kind,
  COALESCE(revision.deck_id, linked.id) AS deck_id,
  revision.number AS revision_number,
  COALESCE(deck.name, linked.name, opponent.name) AS deck_name,
  COALESCE(deck.artwork,
    (SELECT entry.printing_id FROM deck_entry entry
      WHERE entry.revision_id = revision.id AND entry.section = 'main' AND entry.commander = 1
      ORDER BY entry.id LIMIT 1),
    linked.artwork, opponent.artwork, opponent.commander) AS cover_printing_id,
  COALESCE(
    (SELECT entry.printing_id FROM deck_entry entry
      WHERE entry.revision_id = revision.id AND entry.section = 'main' AND entry.commander = 1
      ORDER BY entry.id LIMIT 1 OFFSET 1),
    opponent.partner_commander) AS partner_printing_id,
  COALESCE(
    (SELECT entry.printing_id FROM deck_entry entry
      WHERE entry.revision_id = revision.id AND entry.section = 'main' AND entry.commander = 1
      ORDER BY entry.id LIMIT 1),
    opponent.commander) AS commander_printing_id`;

const seatJoins = `FROM game_seat seat
  JOIN profile ON profile.id = seat.profile_id
  LEFT JOIN deck_revision revision ON revision.id = seat.deck_revision_id
  LEFT JOIN deck ON deck.id = revision.deck_id
  LEFT JOIN opponent_deck opponent ON opponent.id = seat.opponent_deck_id
  LEFT JOIN deck linked ON linked.id = opponent.linked_deck_id AND ${isLinkedToMe('profile')}`;

const placeholders = (count: number) => Array<string>(count).fill('?').join(', ');

async function seatsOf(db: SqlDatabase, gameIds: readonly string[]): Promise<Map<string, GameSeatDetail[]>> {
  const seats = new Map<string, GameSeatDetail[]>();
  if (gameIds.length === 0) return seats;
  const rows = await db.getAllAsync<GameSeatDetail>(
    `SELECT ${seatColumns} ${seatJoins} WHERE seat.game_id IN (${placeholders(gameIds.length)}) ORDER BY seat.seat`,
    [...gameIds],
  );
  for (const row of rows) {
    const list = seats.get(row.game_id) ?? [];
    list.push(row);
    seats.set(row.game_id, list);
  }
  return seats;
}

type SummaryRow = Omit<GameSummary, 'seats'> & { live_state?: string | null };

const summaryColumns = `game.id, game.played_on, game.started_at, game.ended_at, game.status, game.winner_seat, game.starting_life,
  game.sync_commander_damage, game.starting_seat, game.seat_count, game.created_at, game.updated_at,
  CASE WHEN json_valid(game.live_state) THEN json_extract(game.live_state, '$.turn') END AS turns,
  CASE WHEN json_valid(game.live_state) THEN json_extract(game.live_state, '$.round') END AS rounds`;

async function withSeats(db: SqlDatabase, rows: SummaryRow[]): Promise<GameSummary[]> {
  const seats = await seatsOf(
    db,
    rows.map((row) => row.id),
  );
  return rows.map(({ live_state: _state, ...row }) => ({ ...row, seats: seats.get(row.id) ?? [] }));
}

/** The seats chosen so far for a game, in seat order. */
export function listGameSeats(db: SqlDatabase, gameId: string): Promise<GameSeatDetail[]> {
  return db.getAllAsync<GameSeatDetail>(`SELECT ${seatColumns} ${seatJoins} WHERE seat.game_id = ? ORDER BY seat.seat`, [gameId]);
}

/**
 * Chooses who sits in a seat and with which deck, or clears the seat (null).
 * The seat's journal is kept. Choosing the deck a seat already has keeps the
 * revision it was linked to, so a game doesn't move to a newer list.
 */
export async function setGameSeat(
  db: SqlDatabase,
  gameId: string,
  seat: number,
  player: SeatPlayer | null,
  newId: () => string,
  options: { color?: SeatColor; partner?: boolean } = {},
): Promise<void> {
  if (!player) {
    await db.runAsync('DELETE FROM game_seat WHERE game_id = ? AND seat = ?', [gameId, seat]);
    return;
  }
  const deckId = player.deckId ?? null;
  const opponentDeckId = deckId ? null : (player.opponentDeckId ?? null);
  let revisionId: string | null = null;
  if (deckId) {
    const kept = await db.getFirstAsync<{ id: string }>(
      `SELECT revision.id FROM game_seat seat JOIN deck_revision revision ON revision.id = seat.deck_revision_id
       WHERE seat.game_id = ? AND seat.seat = ? AND revision.deck_id = ?`,
      [gameId, seat, deckId],
    );
    const current = kept ?? (await db.getFirstAsync<{ id: string }>('SELECT id FROM deck_revision WHERE deck_id = ? ORDER BY number DESC LIMIT 1', [deckId]));
    if (!current) throw new Error('That deck has no list to link.');
    revisionId = current.id;
  }
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM game_seat WHERE game_id = ? AND seat = ?', [gameId, seat]);
  if (existing) {
    // An existing seat keeps its color and Partner toggle.
    await db.runAsync('UPDATE game_seat SET profile_id = ?, deck_revision_id = ?, opponent_deck_id = ? WHERE id = ?', [
      player.profileId,
      revisionId,
      opponentDeckId,
      existing.id,
    ]);
    return;
  }
  // The device doesn't enforce one color per game (the account does, at the end of each sync), so
  // pick one no other seat has: the one asked for, else the seat's usual one, else the first free.
  const taken = new Set(
    (await db.getAllAsync<{ color: string }>('SELECT color FROM game_seat WHERE game_id = ?', [gameId])).map((row) => row.color),
  );
  const color = [options.color, defaultSeatColors[seat], ...defaultSeatColors].find((candidate) => candidate && !taken.has(candidate)) ?? 'red';
  await db.runAsync(
    `INSERT INTO game_seat (id, game_id, seat, profile_id, deck_revision_id, opponent_deck_id, color, partner, journal)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [newId(), gameId, seat, player.profileId, revisionId, opponentDeckId, color, options.partner ? 1 : 0],
  );
}

/** A seat's notes on the game: how it went, what was learned, changes needed. Needs a player in the seat. */
export async function setSeatJournal(db: SqlDatabase, gameId: string, seat: number, journal: string): Promise<void> {
  const text = journal.trim();
  await db.runAsync('UPDATE game_seat SET journal = ? WHERE game_id = ? AND seat = ?', [text || null, gameId, seat]);
}

/**
 * Puts the same players and decks at a new game's table, for the next game
 * with the same group. Your decks link to their current revision.
 */
export async function copyGameSeats(db: SqlDatabase, fromGameId: string, toGameId: string, seatCount: number, newId: () => string) {
  const seats = await db.getAllAsync<GameSeatRow & { deck_id: string | null }>(
    `SELECT seat.*, revision.deck_id FROM game_seat seat LEFT JOIN deck_revision revision ON revision.id = seat.deck_revision_id
     WHERE seat.game_id = ? AND seat.seat < ? ORDER BY seat.seat`,
    [fromGameId, seatCount],
  );
  for (const seat of seats) {
    await setGameSeat(
      db,
      toGameId,
      seat.seat,
      { profileId: seat.profile_id, deckId: seat.deck_id, opponentDeckId: seat.opponent_deck_id },
      newId,
      { color: seat.color, partner: seat.partner === 1 },
    );
  }
}

/**
 * Ended games that count, newest first; only those where `deckId` was played (one of its revisions, or a
 * friend's-deck shortcut you matched to it), when given. A game someone else recorded appears once you approve it.
 */
export async function listGames(db: SqlDatabase, options: { deckId?: string; limit?: number } = {}): Promise<GameSummary[]> {
  const filters = [ended, isApproved('game')];
  const params: (string | number)[] = [];
  if (options.deckId) {
    filters.push(`EXISTS (SELECT 1 FROM game_seat seat
      LEFT JOIN deck_revision revision ON revision.id = seat.deck_revision_id
      LEFT JOIN opponent_deck shortcut ON shortcut.id = seat.opponent_deck_id
      LEFT JOIN profile friend ON friend.id = seat.profile_id
      WHERE seat.game_id = game.id AND (revision.deck_id = ? OR (shortcut.linked_deck_id = ? AND ${isLinkedToMe('friend')})))`);
    params.push(options.deckId, options.deckId);
  }
  let limit = '';
  if (options.limit !== undefined) {
    limit = 'LIMIT ?';
    params.push(options.limit);
  }
  const rows = await db.getAllAsync<SummaryRow>(
    `SELECT ${summaryColumns} FROM game WHERE ${filters.join(' AND ')}
     ORDER BY game.played_on DESC, COALESCE(game.ended_at, game.created_at) DESC ${limit}`,
    params,
  );
  return withSeats(db, rows);
}

/** Finished games other people recorded that are waiting for your approval, newest first. */
export async function listPendingGames(db: SqlDatabase): Promise<GameSummary[]> {
  const rows = await db.getAllAsync<SummaryRow>(
    `SELECT ${summaryColumns} FROM game WHERE ${ended} AND ${isPending('game')}
     ORDER BY game.played_on DESC, COALESCE(game.ended_at, game.created_at) DESC`,
    [],
  );
  return withSeats(db, rows);
}

/** How many games are waiting for your approval (for the badge). */
export async function countPendingGames(db: SqlDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(`SELECT count(*) AS n FROM game WHERE ${ended} AND ${isPending('game')}`, []);
  return row?.n ?? 0;
}

/** A saved game with everything needed to show and replay it, or null. */
export async function getGame(db: SqlDatabase, id: string): Promise<GameDetail | null> {
  const row = await db.getFirstAsync<SummaryRow & { live_state: string | null }>(
    `SELECT ${summaryColumns}, game.live_state FROM game WHERE game.id = ?`,
    [id],
  );
  if (!row) return null;
  const [summary] = await withSeats(db, [row]);
  const snapshotRows = await db.getAllAsync<GameSnapshotRow>('SELECT * FROM game_snapshot WHERE game_id = ? ORDER BY turn', [id]);
  const endRow = snapshotRows.find(isEndSnapshotRow);
  const snapshots = snapshotRows.filter((snapshot) => snapshot !== endRow).map(snapshotFromRow);
  const seatCount = row.seat_count ?? 4;
  let final: TurnSnapshot | null = null;
  let colors: SeatColor[] = defaultSeatColors.slice(0, seatCount);
  let partner: boolean[] = Array<boolean>(seatCount).fill(false);
  try {
    const state = row.live_state ? (JSON.parse(row.live_state) as Partial<TurnSnapshot & { colors: SeatColor[]; partner: boolean[] }>) : null;
    if (state && Array.isArray(state.life) && Array.isArray(state.commanderDamage)) {
      final = {
        turn: state.turn ?? 1,
        round: state.round ?? 1,
        activeSeat: state.activeSeat ?? 0,
        life: state.life,
        commanderDamage: state.commanderDamage,
      };
      if (Array.isArray(state.colors)) colors = state.colors;
      if (Array.isArray(state.partner)) partner = state.partner;
    }
  } catch {
    final = null;
  }
  // The saved end of the game also reaches other devices, which don't have live_state.
  if (endRow) final = endSnapshotFromRow(endRow);
  return { ...summary!, snapshots, final, colors, partner };
}

/** A game entered after it was played, without the tracker. */
export interface LoggedGame {
  playedOn: string;
  seatCount: number;
  ending: GameEnding;
  /** One entry per seat; null for a seat whose player isn't recorded. */
  seats: readonly (SeatPlayer | null)[];
  /** Journals by seat number. */
  journals?: Readonly<Record<number, string>>;
}

function endingColumns(ending: GameEnding): { status: GameRow['status']; winner: number | null } {
  switch (ending.kind) {
    case 'win':
      return { status: 'completed', winner: ending.seat };
    case 'draw':
      return { status: 'drawn', winner: null };
    case 'abandon':
      return { status: 'abandoned', winner: null };
  }
}

function checkDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new RangeError('Use a date like 2026-12-13.');
  return date;
}

/** Saves a game that was played without the tracker. Returns its id. */
export async function logGame(db: SqlDatabase, game: LoggedGame, ids: { newId: () => string; now?: () => Date }): Promise<string> {
  if (!seatCounts.includes(game.seatCount as (typeof seatCounts)[number])) throw new RangeError('A game has 2 to 6 seats.');
  if (game.ending.kind === 'win' && !(game.ending.seat >= 0 && game.ending.seat < game.seatCount)) {
    throw new RangeError('The winner is not at the table.');
  }
  const id = ids.newId();
  const now = (ids.now?.() ?? new Date()).toISOString();
  const { status, winner } = endingColumns(game.ending);
  await db.transaction(async (tx) => {
    await tx.runAsync(
      `INSERT INTO game (id, played_on, started_at, ended_at, status, winner_seat, starting_life, sync_commander_damage, starting_seat,
         live_state, seat_count, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, ?, 40, 1, 0, NULL, ?, ?, ?)`,
      [id, checkDate(game.playedOn), now, status, winner, game.seatCount, now, now],
    );
    for (let seat = 0; seat < game.seatCount; seat++) {
      const player = game.seats[seat];
      if (!player) continue;
      await setGameSeat(tx, id, seat, player, ids.newId);
      const journal = game.journals?.[seat];
      if (journal) await setSeatJournal(tx, id, seat, journal);
    }
  });
  return id;
}

/** Corrects an ended game's result or date. */
export async function updateGame(
  db: SqlDatabase,
  id: string,
  changes: { ending?: GameEnding; playedOn?: string },
  now: () => Date = () => new Date(),
): Promise<void> {
  if (changes.ending) {
    const { status, winner } = endingColumns(changes.ending);
    await db.runAsync('UPDATE game SET status = ?, winner_seat = ?, updated_at = ? WHERE id = ?', [status, winner, now().toISOString(), id]);
  }
  if (changes.playedOn !== undefined) {
    await db.runAsync('UPDATE game SET played_on = ?, updated_at = ? WHERE id = ?', [checkDate(changes.playedOn), now().toISOString(), id]);
  }
}

/** Deletes a game with its seats, journals and replay. */
export async function deleteGame(db: SqlDatabase, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.runAsync('DELETE FROM game_snapshot WHERE game_id = ?', [id]);
    await tx.runAsync('DELETE FROM game_seat WHERE game_id = ?', [id]);
    await tx.runAsync('DELETE FROM game WHERE id = ?', [id]);
  });
}

/** A deck's record overall and for each revision that was played. */
export interface DeckGameRecord {
  record: GameRecord;
  revisions: { number: number; created_at: string; record: GameRecord }[];
}

/**
 * Your deck's wins and losses (docs/stats.md): games where the deck's owner
 * played it. Drawn games count as played but not toward the win rate;
 * abandoned and unfinished games are left out, as in the deck library.
 */
export async function deckGameRecord(db: SqlDatabase, deckId: string): Promise<DeckGameRecord> {
  const rows = await db.getAllAsync<{ number: number | null; revision_created_at: string | null; seat: number; status: GameRow['status']; winner_seat: number | null }>(
    `SELECT number, revision_created_at, seat, status, winner_seat FROM (${deckSeats}) WHERE deck_id = ? ORDER BY number`,
    [deckId],
  );
  const outcome = (row: (typeof rows)[number]) => seatOutcome({ status: row.status, winnerSeat: row.winner_seat }, row.seat);
  // A matched shortcut doesn't say which list was played: it counts overall, not for a revision.
  const byRevision = new Map<number, typeof rows>();
  for (const row of rows) if (row.number !== null) byRevision.set(row.number, [...(byRevision.get(row.number) ?? []), row]);
  return {
    record: gameRecord(rows.map(outcome)),
    revisions: [...byRevision].map(([number, list]) => ({ number, created_at: list[0]!.revision_created_at!, record: gameRecord(list.map(outcome)) })),
  };
}

/** Today's local date, for a new logged game. */
export function today(now: Date = new Date()): string {
  return localDate(now);
}
